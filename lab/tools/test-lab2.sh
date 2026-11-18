#!/bin/bash
# Lab 2, milestone 2 (Issue #475): the code side of "lab 2", against a fake `aws`. No AWS call. Part of ./ci.sh.
# It proves: lab2 is a row in lab/labs.json (ports only, AI off, every other lab AI on); an AI-off lab makes no Bedrock or AgentCore
# call (the bridge, agent.sh, kb.sh); its role template denies both; the nightly down runs for lab 2 only, from a private settings
# file, and writes no account number or ARN; the launchd file names 23:00. No account, profile or ARN of lab 2 is in these files.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
ROOT="$(dirname "$LAB_DIR")"
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/evidence"
# A made-up number, built here so that no 12-digit number is written in a file (the leak check at the end looks for them).
export DF_FAKE_ACCT; DF_FAKE_ACCT="$(printf '%s%s' 99998 8887777)"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# The fake aws: it writes each call to calls.log, answers an empty list, and gives the account of the fake sign-in.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
case "$*" in
  "sts get-caller-identity"*) echo "$DF_FAKE_ACCT" ;;
  "sts assume-role"*) echo AROAFAKE:defense-factory-check ;;
  "cloudformation describe-stacks"*) exit 255 ;;
  *) echo '[]' ;;
esac
FAKE
chmod +x "$T/bin/aws"
: > "$T/calls.log"
reset() { : > "$T/calls.log"; }
calls() { wc -l < "$T/calls.log" | tr -d ' '; }

# 1. The row. Ports from the table, AI off for lab2 only.
out="$(DF_LAB_NAME=lab2 node "$LAB_DIR/tools/lab-name.ts" shell)"
grep -q '^LAB=lab2$' <<< "$out" && grep -q '^STACK=defense-factory-lab-lab2$' <<< "$out" && grep -q '^AI=off$' <<< "$out" || fail "lab2 does not resolve with AI off: $out"
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).filter((l) => l !== "lab2").join(" "))' "$LAB_DIR/labs.json"); do
  DF_LAB_NAME="$lab" node "$LAB_DIR/tools/lab-name.ts" shell | grep -q '^AI=on$' || fail "lab $lab does not have the AI on"
done
ok "lab2 is in lab/labs.json with its own ports and the AI off; every other lab has the AI on"

# 2. The bridge. Lab 2: no AWS call at all (not even a sign-in check); the gate and agentProblem() say the AI is off.
reset
res="$(cd "$ROOT" && env DF_LAB_NAME=lab2 DF_FAKE="$T" DF_AWS_COMMAND="$T/bin/aws" DF_BRIDGE_ROLE=off node lab/tools/ai-off-probe.ts)"
[ "$(calls)" = 0 ] || fail "lab2 made an AWS call: $(cat "$T/calls.log")"
node -e 'const r = JSON.parse(process.argv[1]); if (r.aiOff !== true || !/switched off/.test(r.problem) || !/switched off/.test(r.gate)) { console.error(r); process.exit(1); }' "$res" || fail "lab2's bridge does not say the AI is off: $res"
# The same probe in a lab with the AI on must reach AWS (a control: the gate is not a block that always closes).
reset
res="$(cd "$ROOT" && env DF_LAB_NAME=worker1 DF_FAKE="$T" DF_AWS_COMMAND="$T/bin/aws" DF_BRIDGE_ROLE=off node lab/tools/ai-off-probe.ts)"
grep -q 'bedrock-agentcore-control list-harnesses' "$T/calls.log" || fail "worker1 did not reach AWS for an AI call: $res"
node -e 'const r = JSON.parse(process.argv[1]); if (r.aiOff !== false) process.exit(1)' "$res" || fail "worker1 has the AI off: $res"
ok "lab 2's bridge makes no AWS call for the AI (agentProblem and aws() both refuse); a lab with the AI on still reaches it"

# 3. The scripts that create or read the AI: agent.sh and kb.sh stop before the first call.
for sh in agent.sh kb.sh; do
  reset
  set +e; msg="$(env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME=lab2 DF_LAB_EVIDENCE_DIR="$T/evidence" bash "$LAB_DIR/$sh" status 2>&1)"; rc=$?; set -e
  [ "$rc" = 1 ] && grep -q "switched off in lab lab2" <<< "$msg" || fail "$sh in lab2: exit $rc, $msg"
  [ "$(calls)" = 0 ] || fail "$sh in lab2 made an AWS call: $(cat "$T/calls.log")"
done
ok "agent.sh and kb.sh stop in lab 2 at once, with a STOP line and no AWS call"

# 4. The role. The template denies Bedrock and AgentCore for DenyAi=yes only; bridge-role.sh passes it from the lab's row.
# contract: these are the exact words of lab/bridge-role.yaml: one policy, an explicit Deny of both action prefixes on every resource, only under AiOff.
region="$(awk '/!If/{on=1} on{print} /AWS::NoValue/{if(on) exit}' "$LAB_DIR/bridge-role.yaml")"
grep -q 'AiOff' <<< "$region" && grep -q 'Effect: Deny' <<< "$region" && grep -q '"bedrock:\*"' <<< "$region" && grep -q '"bedrock-agentcore:\*"' <<< "$region" \
  && grep -q 'Resource: "\*"' <<< "$region" && ! grep -q 'Effect: Allow' <<< "$region" || fail "the role template has no explicit deny of bedrock and bedrock-agentcore under AiOff: $region"
grep -q 'AiOff: !Equals \[!Ref DenyAi, "yes"\]' "$LAB_DIR/bridge-role.yaml" && grep -q 'Default: "no"' "$LAB_DIR/bridge-role.yaml" || fail "DenyAi is not off by default"
deploy_of() { # <lab>: the deploy call of bridge-role.sh up in that lab
  reset; /bin/rm -rf "$T/locks"; echo "$DF_FAKE_ACCT" > "$T/account"
  env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME="$1" DF_LAB_ACCOUNT_FILE="$T/account" DF_LAB_EVIDENCE_DIR="$T/evidence" \
    DF_BRIDGE_LOCK="$T/locks/bridge-role.lock" bash "$LAB_DIR/bridge-role.sh" up > "$T/up.out" 2>&1 || fail "bridge-role.sh up in $1: $(cat "$T/up.out")"
  grep 'cloudformation deploy' "$T/calls.log"
}
d2="$(deploy_of lab2)"; d1="$(deploy_of worker1)"
grep -q -- '--parameter-overrides DenyAi=yes' <<< "$d2" || fail "lab2's role deploy does not pass DenyAi=yes: $d2"
grep -q -- '--parameter-overrides DenyAi=no' <<< "$d1" || fail "worker1's role deploy does not pass DenyAi=no: $d1"
[ "$(grep -o 'template-hash=[0-9a-f]*' <<< "$d2")" != "$(grep -o 'template-hash=[0-9a-f]*' <<< "$d1")" ] || fail "the template hash does not follow DenyAi"
ok "the role template denies bedrock:* and bedrock-agentcore:* only with DenyAi=yes; lab 2 deploys it with yes, another lab with no, and the hash follows the choice"

# 5. The nightly down, in a copy of the lab folder with a fake lab.sh and a fake read-back (no AWS at all).
R="$T/repo"; mkdir -p "$R/lab/tools" "$R/app/src/core"
cp "$LAB_DIR/nightly-down.sh" "$R/lab/"; cp "$LAB_DIR/labs.json" "$R/lab/"; cp "$LAB_DIR/tools/lab-name.ts" "$R/lab/tools/"; cp "$ROOT/app/src/core/labname.ts" "$R/app/src/core/"
ACCT="$(printf '%s%s' 12345 6789012)"
cat > "$R/lab/lab.sh" <<FAKE
#!/bin/bash
echo "lab.sh \$* lab=\$DF_LAB_NAME profile=\$DF_LAB_PROFILE" >> "$T/order.log"
echo "Deleting stack in account $ACCT: arn:aws:iam::$ACCT:role/something"
exit \${FAKE_DOWN_EXIT:-0}
FAKE
cat > "$R/lab/tools/teardown-readback.py" <<FAKE
#!/usr/bin/env python3
import os, sys
open("$T/order.log", "a").write("readback lab=%s profile=%s\n" % (os.environ["DF_LAB_NAME"], os.environ["AWS_PROFILE"]))
print("servers: 0 running; account $ACCT")
sys.exit(int(os.environ.get("FAKE_READBACK_EXIT", "0")))
FAKE
chmod +x "$R/lab/lab.sh" "$R/lab/tools/teardown-readback.py"
echo "$ACCT" > "$T/lab2-account"
printf 'DF_LAB_PROFILE=lab2-test-profile\nDF_LAB_ACCOUNT_FILE=%s\n' "$T/lab2-account" > "$T/lab2.env"
nightly() { env -u BASH_ENV HOME="$T/home" DF_LAB2_ENV="${ENVF:-$T/lab2.env}" DF_NIGHTLY_LOG_DIR="$T/nlogs" DF_LAB_NAME=worker1 "$@" bash "$R/lab/nightly-down.sh"; }
rm -f "$T/order.log"; touch "$T/order.log"
ENVF="$T/none.env"; set +e; nightly > "$T/n.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && [ ! -s "$T/order.log" ] || fail "no settings file: exit $rc, ran: $(cat "$T/order.log")"
printf 'DF_LAB_PROFILE=lab2-test-profile\n' > "$T/half.env"; ENVF="$T/half.env"; set +e; nightly > "$T/n.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && [ ! -s "$T/order.log" ] || fail "a settings file with no account file: exit $rc, ran: $(cat "$T/order.log")"
unset ENVF
nightly > "$T/n.out" 2>&1 || fail "the nightly down failed: $(cat "$T/n.out")"
[ "$(cut -d' ' -f1 "$T/order.log" | tr '\n' ' ')" = "lab.sh readback " ] && grep -q 'lab.sh down lab=lab2 profile=lab2-test-profile' "$T/order.log" && grep -q 'readback lab=lab2 profile=lab2-test-profile' "$T/order.log" \
  || fail "the nightly down did not run down then the read-back for lab2 with the settings file's profile (the caller said worker1): $(cat "$T/order.log")"
cat "$T"/nlogs/nightly-down-*.log "$T/n.out" > "$T/all.txt"
! grep -qE '[0-9]{12}' "$T/all.txt" && ! grep -q 'arn:aws' "$T/all.txt" && grep -q '<account>' "$T/all.txt" && grep -q '<arn>' "$T/all.txt" || fail "the log or the screen shows an account number or an ARN: $(cat "$T/all.txt")"
: > "$T/order.log"; set +e; FAKE_DOWN_EXIT=3 nightly > "$T/n.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && ! grep -q readback "$T/order.log" || fail "a failed down must stop before the read-back (exit $rc): $(cat "$T/order.log")"
: > "$T/order.log"; set +e; FAKE_READBACK_EXIT=1 nightly > "$T/n.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q readback "$T/order.log" || fail "a failed read-back must fail the run (exit $rc)"
ok "nightly-down.sh needs the private settings file (both names), runs lab 2 only (down, then the read-back), stops on a failed down or read-back, and logs no account number or ARN"

# 6. The launchd file: 23:00, this script, and its two placeholders. Nothing here loads it.
python3 - "$LAB_DIR/launchd/lab2-nightly-down.plist" <<'PY' || fail "the launchd file is not a 23:00 job for lab/nightly-down.sh"
import plistlib, sys
p = plistlib.load(open(sys.argv[1], "rb"))
when = p["StartCalendarInterval"]
assert (when["Hour"], when["Minute"]) == (23, 0) and set(when) == {"Hour", "Minute"}, when
assert p["ProgramArguments"][-1].endswith("/lab/nightly-down.sh") and p["ProgramArguments"][-1].startswith("__REPO__/"), p["ProgramArguments"]
assert "lab2" in p["Label"] and p["StandardOutPath"].startswith("__HOME__/"), p
PY
ok "the launchd file runs lab/nightly-down.sh at 23:00 and has only the two placeholders (nothing is installed by this check)"

# 7. The words of lab 2 stay generic: no account number (12 digits) and no ARN with an account in the files of this milestone.
for f in labs.json nightly-down.sh launchd/lab2-nightly-down.plist bridge-role.yaml bridge-role.sh tools/ai-off-probe.ts; do
  ! grep -qE '[0-9]{12}|arn:aws[a-z-]*:[a-z0-9-]*:[a-z0-9-]*:[0-9]' "$LAB_DIR/$f" || fail "$f has an account number or an ARN with an account"
done
ok "no account number or ARN with an account in the files of lab 2"
echo "lab 2 (code only) with a fake aws: all checks passed"
