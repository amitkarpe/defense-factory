#!/bin/bash
# The whole Defense Factory loop on fresh lab servers, with nobody clicking:
#
#   lab up -> page and bridge -> browser test (drop, Approve, fix, read-back, proof, audit)
#          -> versions read back from AWS, independently -> scanner agrees -> lab down
#
# The Approve in this test is pressed by an agent. It is recorded as
# "TEST approval by agent" and is never counted as a human approval (POLICY.md).
#
#   lab/e2e.sh                 the whole loop
#   DF_E2E_REUSE=1             use servers that are already running
#   DF_E2E_KEEP=1              do not delete the servers at the end (they still delete themselves)
#   DF_E2E_SKIP_SCANNER=1      do not wait for Amazon Inspector to agree
#   DF_E2E_SKIP_FAILURE=1      do not run the failure path first (a fix that fails on purpose, then the roll-back)
#   DF_E2E_FILE, DF_E2E_GROUPS, DF_E2E_EXPECT, DF_E2E_AGENT   passed to the browser test (app/e2e/lab.spec.ts)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
export AWS_PROFILE="${DF_LAB_PROFILE:-amit}" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
OUT="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab}/e2e-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
say() { echo "$(date -u +%H:%M:%SZ) $*" | tee -a "$OUT/steps.log"; }
STARTED=()
cleanup() { for pid in "${STARTED[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT

stack() { aws cloudformation describe-stacks --stack-name defense-factory-lab --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }

if [ "$(stack)" = "NONE" ]; then
  say "1/7 Creating fresh lab servers"
  "$HERE/lab.sh" up >> "$OUT/lab-up.log" 2>&1
elif [ -n "${DF_E2E_REUSE:-}" ]; then
  say "1/7 Using the lab servers that are already running"
else
  echo "STOP: lab servers already exist. Run lab/lab.sh down first, or set DF_E2E_REUSE=1." >&2; exit 1
fi

say "2/7 Starting the bridge (test approvals) and the page"
if curl -fs 127.0.0.1:4401/api/health > "$OUT/health.json" 2>/dev/null; then
  grep -q '"approval":"TEST"' "$OUT/health.json" || { echo "STOP: a bridge is running without test approvals. Stop it first." >&2; exit 1; }
else
  # The test keeps its own log file, so test approvals do not mix with the owner's real log.
  (cd "$ROOT/app" && DF_APPROVER=test-agent DF_LEDGER_FILE="$OUT/ledger.jsonl" exec node ../bridge/server.ts >> "$OUT/bridge.log" 2>&1) & STARTED+=($!)
fi
if ! curl -fs -o /dev/null 127.0.0.1:4400/; then
  (cd "$ROOT/app" && exec npx vite --host 127.0.0.1 --port 4400 --strictPort >> "$OUT/page.log" 2>&1) & STARTED+=($!)
fi
for _ in $(seq 1 30); do curl -fs 127.0.0.1:4400/api/health > "$OUT/health.json" 2>/dev/null && break; sleep 1; done
grep -q '"approval":"TEST"' "$OUT/health.json" || { echo "STOP: the page cannot reach the bridge." >&2; exit 1; }

say "3/7 Waiting until both servers are online and the scanner has started (it may still be working; the page says so)"
ready=""
for _ in $(seq 1 90); do
  curl -fs 127.0.0.1:4400/api/servers > "$OUT/servers.json" 2>/dev/null || true
  ready="$(python3 -c 'import json,sys
try: s=json.load(open(sys.argv[1]))["servers"]
except Exception: s=[]
print("yes" if len(s)==2 and all(x["online"] and x["scanned"] and x["findings"]>100 for x in s) else "")' "$OUT/servers.json")"
  [ -n "$ready" ] && break
  sleep 20
done
[ -n "$ready" ] || { echo "STOP: the servers or the scanner were not ready in 30 minutes." >&2; exit 1; }
say "    ready: $(python3 -c 'import json,sys; print(", ".join("%s %d findings" % (x["name"], x["findings"]) for x in json.load(open(sys.argv[1]))["servers"]))' "$OUT/servers.json")"

versions() { # the installed versions on both servers, read from AWS without the bridge
  local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:project,Values=defense-factory \
    --parameters '{"commands":["echo host $(hostname)","rpm -q sudo openssl curl-minimal kernel","echo running $(uname -r)"]}' --query Command.CommandId --output text)"
  sleep 8
  aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[InstanceName,Status,CommandPlugins[0].Output]' --output text \
    | sed -E 's/(^|[^a-z0-9])(i|ip)-[0-9a-f-]{8,}[a-z0-9.-]*/\1(server)/g'
}

if [ -z "${DF_E2E_SKIP_FAILURE:-}" ]; then
  say "4a  Failure path: the ${DF_E2E_FAIL:-openssl} fix is broken on purpose on server a"
  versions > "$OUT/failure-before.txt"
  "$HERE/lab.sh" fault a "${DF_E2E_FAIL:-openssl}*" >> "$OUT/steps.log" 2>&1
  (cd "$ROOT/app" && DF_E2E_LAB=1 DF_E2E_FAILURE=1 DF_E2E_SHOTS="$OUT" DF_E2E_OUT="$OUT/playwright" npx playwright test e2e/failure.spec.ts) 2>&1 | tee -a "$OUT/browser-test.log"
  "$HERE/lab.sh" fault a clear >> "$OUT/steps.log" 2>&1
  versions > "$OUT/failure-after.txt"
  # Independent proof: after the roll-back both servers have the versions they had before, and server b never got an update command.
  cmp -s <(grep -E '^(sudo|openssl|curl|kernel)' "$OUT/failure-before.txt" | sort) <(grep -E '^(sudo|openssl|curl|kernel)' "$OUT/failure-after.txt" | sort) \
    || { echo "STOP: after the roll-back the versions are not the versions from before." >&2; exit 1; }
  b_id="$(aws ec2 describe-instances --filters Name=tag:Name,Values=defense-factory-lab-b Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)"
  b_updates="$(aws ssm list-commands --instance-id "$b_id" --filters key=DocumentName,value=defense-factory-update-packages --query 'length(Commands)' --output text)"
  [ "$b_updates" = "0" ] || { echo "STOP: server b got an update command during the failure path." >&2; exit 1; }
  say "    roll-back proved: versions as before on both servers; update commands sent to server b: $b_updates"
fi

say "4/7 Browser test: drop, Approve, real fix, read-back, proof, audit"
(cd "$ROOT/app" && DF_E2E_LAB=1 DF_E2E_SHOTS="$OUT" DF_E2E_OUT="$OUT/playwright" npx playwright test e2e/lab.spec.ts) 2>&1 | tee -a "$OUT/browser-test.log"

say "5/7 Reading the versions back from AWS, without the bridge"
versions | tee -a "$OUT/readback.txt"

say "5b  Memory: the same advisory again starts no new task"
(cd "$ROOT/app" && DF_E2E_LAB=1 DF_E2E_MEMORY=1 DF_E2E_SHOTS="$OUT" DF_E2E_OUT="$OUT/playwright" npx playwright test e2e/memory.spec.ts) 2>&1 | tee -a "$OUT/browser-test.log"

if [ -z "${DF_E2E_SKIP_SCANNER:-}" ]; then
  say "6/7 Waiting on the proof page for Amazon Inspector to agree (up to ${DF_E2E_SCANNER_MINUTES:-45} minutes)"
  (cd "$ROOT/app" && DF_E2E_LAB=1 DF_E2E_SCANNER=1 DF_E2E_SHOTS="$OUT" DF_E2E_OUT="$OUT/playwright" npx playwright test e2e/scanner.spec.ts) 2>&1 | tee -a "$OUT/browser-test.log" || true
  state="$(curl -fs 127.0.0.1:4400/api/ledger | python3 -c 'import json,sys
e=[x for x in json.load(sys.stdin)["entries"] if x["kind"]=="approved"]
s=e[0]["proof"]["scanner"] if e and e[0].get("proof") else {"state":"waiting"}
print(s["state"] + (" after %d seconds" % s["seconds"] if s.get("seconds") else "") + (", fresh inventory asked from %d servers" % s["asked"] if s.get("asked") else ""))' 2>/dev/null || echo waiting)"
  say "    scanner: $state"
else
  say "6/7 Skipped: not waiting for Amazon Inspector"; state="skipped"
fi
curl -fs 127.0.0.1:4400/api/ledger > "$OUT/ledger.json" || true

if [ -z "${DF_E2E_KEEP:-}" ]; then
  say "7/7 Deleting the lab servers"
  "$HERE/lab.sh" down >> "$OUT/lab-down.log" 2>&1
  say "    stack: $(stack)"
else
  say "7/7 Kept the servers. They delete themselves when idle."
fi
say "Done. Scanner: $state. Evidence: $OUT"
