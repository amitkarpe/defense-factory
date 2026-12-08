#!/bin/bash
# The whole Defense Factory loop on fresh lab servers, with nobody clicking:
#
#   lab up -> the console (LIVE) and the bridge
#          -> three sample notices are read (text, pasted, PDF)                      [intake]
#          -> four notices end in four outcomes; a confirm sends nothing to a server [every notice gets an answer]
#          -> an Excel file, and three files at once: one list, each CVE once        [intake]
#          -> a fix that fails on purpose: partial state, roll-back, server b untouched [safe failure]
#          -> the restart fix, one server at a time                                    [safe failure]
#          -> the fix from the PDF notice: drop, Approve, fix, read-back, proof, audit [the loop]
#          -> the reply page for the sender of that notice, closed, with the proof    [reply]
#          -> versions read back from AWS, independently
#          -> the same notice again: handled before, no new task                      [memory]
#          -> ten sample pairs: a repeat in other words is recognised, a look-alike is not [memory]
#          -> a question to the memory; the memory exported, and imported into an empty log [memory]
#          -> the scanner agrees, with the measured time on the proof                 [faster agreement]
#          -> earned automation: the no-restart fix type has a clean record; the manager promotes it; a vim notice is fixed
#             with no Approve; a bind fix that is broken on purpose ends the promotion at once            [earned automation]
#          -> the loop on four servers: two more fresh servers; a bind fix in three batches with a health check, and the
#             learned scanner timing; a planted unhealthy server stops a wget fix, its package roll-back fails (the earlier
#             version is gone), the snapshot takes the server back; a kernel fix that restarted a server goes back to
#             its snapshot; read-back from AWS; no snapshot left; the two servers deleted                 [the loop, more exact]
#          -> more ways in: a mail file from the mail folder (a forwarded notice); one drop of a mail with a table attached,
#             a scanned PDF (read on this Mac) and notices for GitLab, MongoDB and Docker, each with the right outcome;
#             the jq fix from the table in the mail, read back from AWS                                  [more ways in]
#          -> rule checks: Prowler reads the account; one Approve runs the three fixes the person ticked on this project's own resources (the paid one is ticked by the spec on purpose);
#             Prowler agrees; proof; a read-back from AWS, and other work is as it was                     [routine work]
#          -> cost and tidy-up: two planted leftovers of this project are shown in dollars, approved, deleted, read back;
#             other work is listed and is as it was                                                        [routine work]
#          -> weekly patching: scan, the AI explains a server row and a missing-patch row (writes nothing), Approve, install one server at a time, proof, read-back, the schedule [routine work]
#          -> the monthly image: two images of the patched builder, Approve, replace one server at a time, proof,
#             the old image deleted, a roll-back to the image before, read-back from AWS                   [routine work]
#          -> lab down: the servers, and the images and snapshots this project made
#
# The Approve in this test is pressed by an agent. It is recorded as
# "TEST approval by agent" and is never counted as a human approval (POLICY.md).
#
#   lab/e2e.sh                 the whole loop
#   DF_E2E_REUSE=1             use servers that are already running
#   DF_E2E_KEEP=1              do not delete the servers at the end (they still delete themselves)
#   DF_E2E_SKIP_SCANNER=1      skip only the final agreement of the scanner (step 6). Step 3 still needs the scanner
#   DF_SCANNER=auto|inspector|oss   which scanner (Goal 29, #167). auto (the default): Amazon Inspector when it is on in the account, else Trivy (open source), run on each server
#                              through Systems Manager. In the free lab account Inspector is not available (known gap, #157), so Trivy is used.
#   exit code 3                only with DF_SCANNER=inspector: step 3 found no Amazon Inspector in this account; it stops at once instead of waiting 30 minutes
#   DF_E2E_SKIP_FAILURE=1      do not run the failure path first (a fix that fails on purpose, then the roll-back)
#   DF_E2E_SKIP_NOTICES=1      do not read the three sample notices first
#   DF_E2E_SKIP_OUTCOMES=1     do not run the four outcomes (fix, hosted, not ours, needs a person)
#   DF_E2E_SKIP_INTAKE=1       do not run the Excel file and the drop of three files
#   DF_E2E_SKIP_PAIRS=1        do not run the ten memory pairs, the search and the move of the memory (they need the outcomes step)
#   DF_E2E_SKIP_PATCHING=1     do not run weekly patching (Operations tab) at the end
#   DF_E2E_SKIP_RULES=1        do not run the rule checks (they need Prowler on this Mac; about 7 minutes)
#   DF_E2E_SKIP_S3=1           do not run the S3 bucket step (Prowler again; about 7 minutes)
#   DF_E2E_SKIP_CONTAINERS=1   do not run the container images step (docker on this Mac; about 5 minutes)
#   DF_E2E_SKIP_FUNCTIONS=1    do not run the Lambda functions step (docker on this Mac; about 5 minutes)
#   DF_E2E_SKIP_COSTS=1        do not run cost and tidy-up
#   DF_E2E_SKIP_CRITICAL=1     do not run the critical path
#   DF_E2E_SKIP_TRAIL=1        do not read AWS's own record
#   DF_E2E_SKIP_EARNED=1       do not run earned automation (it needs the scanner's agreement on the main fix)
#   DF_E2E_SKIP_WAYS=1         do not run the mail folder and the mixed drop (a mail, a scanned PDF, other product kinds)
#   DF_E2E_SKIP_LOOP=1         do not run the four-server step (batches, learned timing, the roll-back to the snapshot; about 30 minutes)
#   DF_E2E_SKIP_FLEET=1        do not run the six-server fleet step (batch size 4, a restart window; about 60 minutes; needs 12 vCPU of the shared quota)
#   DF_E2E_SKIP_IMAGES=1       do not run the monthly image (it needs weekly patching first; about 35 minutes)
#   DF_E2E_SKIP_RESTART=1      do not run the restart fix (the kernel) before the main fix
#   DF_E2E_FROM=<step>         start at that step: every step before it that has a skip switch is skipped (the setup still runs).
#                              From pairs on the main fix and the memory step are skipped too: on kept servers they have nothing
#                              left to fix, and a new bridge has no memory of it (run 11, 16 Nov 2026). Names in order: notices outcomes intake failure critical
#                              restart pairs earned loop fleet ways rules s3 containers functions costs patching images trail.
#                              Two exceptions: trail is refused as a start (it needs this run's own critical and main fixes), and from
#                              pairs on it is skipped, so only a full run proves it.
#                              From rules on, the scanner wait is skipped too. With DF_E2E_KEEP=1 a failed run leaves its servers,
#                              and the next run starts at the failed step with DF_E2E_REUSE=1 (end with a run without KEEP, or
#                              lab/lab.sh down). A fix at step 6r then costs the setup and 6r to the end, not the whole loop.
#   DF_E2E_FILE, DF_E2E_EXPECT, DF_E2E_GROUPS, DF_E2E_AGENT   the main fix (console/web/e2e/lab/fix.spec.ts). Default: the PDF notice
#   DF_E2E_SIGNIN=1            also run the sign-in check: two people register a passkey and sign in, and two sign in with an
#                              e-mail and a password (about 2 minutes). The run's bridge gets its own passkey file in the
#                              evidence folder, so a test never writes the owner's keys.
#   DF_E2E_SOURCE=inspector|alas, DF_E2E_SOURCE_FILE   also check a row that is already safe: the notice drawer names its
#                              source. The notice defaults to ../lab/scenarios/alas-curl-notice.csv for alas, and to
#                              DF_E2E_FILE for inspector. A fresh Amazon feed (ALAS) is read for an alas run,
#                              and again for the container step 6k, whose proof needs it as the second source.
#
#   DF_LAB_NAME                the lab (Goal 19, default worker1, see lab/labs.json): its own stack, servers and ports.
#                              Two runs with two names run at the same time and never touch each other's servers.
#   DF_GATE                    the stuck detector (default $HOME/git/manager/factory/gate.sh). Before step 1, and before
#                              any AWS call, the run executes `check <goal>`. Exit 1 stops the run and prints the gate's
#                              own line. A missing file stops the run in one line: an expensive run does not start blind.
#   DF_GATE_GOAL               the goal number passed to the gate (default 42).
#   DF_E2E_PREFLIGHT_ONLY=1    run the gate and the preflight, then exit 0. No AWS call.
#
# The steps run on the console (LIVE, Goal 41) and nowhere else: a console spec that is not there stops the run. A fake
# Cognito and three test people sign in: Ben Tan (ops) asks, Mei Lin (manager) decides, Dev Kumar (manager) gives a
# critical fix's second approval.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
export AWS_PROFILE="${DF_LAB_PROFILE:-lab}" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
# The names and ports of this lab (LAB, STACK, PAGE_PORT, BRIDGE_PORT, SPARE_PORT, DOC_*). The bridge, the page and the tests get the same lab.
LAB_NAMES="$(node "$HERE/tools/lab-name.ts" shell)" || exit 1
eval "$LAB_NAMES"
export DF_LAB_NAME="$LAB" DF_LAB_STACK="$STACK" DF_PAGE_PORT="$PAGE_PORT" DF_BRIDGE_PORT="$BRIDGE_PORT"
PAGE="127.0.0.1:$PAGE_PORT"
# One folder per run, made atomically (no -p): two runs of one lab never share a log, so one run's "Creating" line is never read by another.
OUT="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}/e2e-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$(dirname "$OUT")"; mkdir "$OUT"
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*" | tee -a "$OUT/steps.log"; }  # Singapore time, for people
# The bridge's own address: the script reads its facts (servers, the log) there.
API="127.0.0.1:$BRIDGE_PORT"
# DF_E2E_PAGE is gone (Goal 41, M4): the loop runs on the console only. A run that still sets the old flag gets one line
# and goes on, so an old habit never starts the old page by surprise.
if [ -n "${DF_E2E_PAGE:-}" ] && [ "$DF_E2E_PAGE" != "console" ]; then
  echo "NOTE: DF_E2E_PAGE=$DF_E2E_PAGE is not read: the loop runs on the console only (Goal 41, M4)." >&2
fi
# DF_E2E_FROM=<step> (two strikes, 16 Nov 2026): the steps before it are skipped with their own switches.
if [ -n "${DF_E2E_FROM:-}" ]; then
  found=""
  for step in notices outcomes intake failure critical restart pairs earned loop fleet ways rules s3 containers functions costs patching images trail; do
    if [ "$step" = "$DF_E2E_FROM" ]; then found=1; break; fi
    export "DF_E2E_SKIP_$(echo "$step" | tr a-z A-Z)=1"
  done
  [ -n "$found" ] || { echo "STOP: DF_E2E_FROM=$DF_E2E_FROM is not a step. Steps in order: notices outcomes intake failure critical restart pairs earned loop fleet ways rules s3 containers functions costs patching images trail." >&2; exit 1; }
  [ "$DF_E2E_FROM" != trail ] || { echo "STOP: trail needs the critical and main steps of the same run; start earlier." >&2; exit 1; }
  case " pairs earned loop fleet ways rules s3 containers functions costs patching images trail " in *" $DF_E2E_FROM "*)
    export DF_E2E_SKIP_MAIN=1 DF_E2E_SKIP_TRAIL=1
    echo "DF_E2E_FROM=$DF_E2E_FROM: the critical and main fixes are skipped, so step 6t (AWS's own record) is skipped too: it needs this run's own approved rsync line. Only a full run proves it." ;;
  esac
  case " rules s3 containers functions costs patching images trail " in *" $DF_E2E_FROM "*) export DF_E2E_SKIP_SCANNER=1 ;; esac
fi
# The Amazon Linux advisories (ALAS) of this run's bridge: a cache in the run's folder. The file is absent until a step reads the feed
# (step 4s with DF_E2E_SOURCE=alas, and always step 6k, whose proof needs it as the second source) and is removed after each,
# so the memory pairs stay "one source only" (the old rule). A missing file means no advisories. (Run 9, 18 Nov 2026: with no feed 6k ended "not proven".)
ALAS_FILE="$OUT/alas.xml.gz"
STARTED=()
TRIED_UP=""     # 1 from the moment this run calls "lab.sh up" until its own final "down"
GREW=""         # 1 while this run has more than two servers (the four- and six-server steps)
# This run owns the stack only when "up" itself created it: up prints "Creating <stack>." after create-stack was accepted.
# A refused "up" (the stack already exists, a lock, a quota) prints nothing like it, so the trap never deletes a stack another run made.
made_stack() { [ -n "$TRIED_UP" ] && grep -q "^Creating $STACK\\. " "$OUT/lab-up.log" 2>/dev/null; }
cleanup() {
  rc=$?
  for pid in "${STARTED[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  # A run that stops on an error must not leave extra servers up (Goal 33 M5: a stopped six-server step left six servers running).
  if [ "$rc" != 0 ] && [ -z "${DF_E2E_KEEP:-}" ]; then
    if made_stack; then
      say "STOPPED (exit $rc): deleting the lab servers this run made"
      "$HERE/lab.sh" down >> "$OUT/lab-down.log" 2>&1 || say "    lab down did not finish: run lab/lab.sh down"
      say "    stack: $(stack)"
    elif [ -n "$GREW" ]; then
      say "STOPPED (exit $rc): back to two servers"
      "$HERE/lab.sh" servers 2 >> "$OUT/lab-up.log" 2>&1 || say "    servers 2 did not finish: run lab/lab.sh servers 2"
    fi
  fi
  return "$rc"
}
trap cleanup EXIT

stack() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }

# Goal 42 slice 5.3 (Issue #417, manager#62 a and c). The gate, then a cheap preflight, both before the first AWS call.
# The first "needs" line is the first header comment that says so. A header is the leading // block.
needs_of() {
  awk '
    /^\/\// { sub(/^\/\/ ?/, ""); if (tolower($0) ~ /needs/) { print; exit } next }
    /^$/ { next }
    { exit }
  ' "$1"
}
# $1 step name, $2 spec file. One line, then stop if the file is not there (the same line pw() uses later).
plan() {
  local spec="e2e/lab/$2" file="$ROOT/console/web/e2e/lab/$2" needs
  [ -f "$file" ] || { echo "STOP: the console spec $spec is not there. The loop runs on the console only (Goal 41, M4)." >&2; exit 1; }
  needs="$(needs_of "$file")"
  [ -n "$needs" ] || needs="(none in the header)"
  echo "step $1: $spec, needs: $needs"
}
preflight() {
  plan people people.spec.ts
  if [ -n "${DF_E2E_SIGNIN:-}" ]; then plan signin signin.spec.ts; plan signin-password signin-password.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_NOTICES:-}" ]; then plan notices notices.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_OUTCOMES:-}" ]; then plan outcomes outcomes.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_INTAKE:-}" ]; then plan intake intake.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_FAILURE:-}" ]; then plan failure failure.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_CRITICAL:-}" ]; then plan critical-decline critical-decline.spec.ts; plan critical critical.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_RESTART:-}" ]; then plan restart restart.spec.ts; fi
  case "${DF_E2E_SOURCE:-}" in inspector|alas) plan source lab-source.spec.ts ;; esac
  if [ -z "${DF_E2E_SKIP_MAIN:-}" ]; then plan fix fix.spec.ts; plan memory memory.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_PAIRS:-}" ] && [ -z "${DF_E2E_SKIP_OUTCOMES:-}" ]; then
    plan pairs pairs.spec.ts; plan memory-tools memory-tools.spec.ts
  fi
  if [ -z "${DF_E2E_SKIP_SCANNER:-}" ]; then plan scanner scanner.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_EARNED:-}" ] && [ -z "${DF_E2E_SKIP_SCANNER:-}" ]; then plan earned earned.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_LOOP:-}" ]; then plan loop loop.spec.ts; plan loop loop.spec.ts; plan loop loop.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_FLEET:-}" ]; then plan fleet fleet.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_WAYS:-}" ]; then plan ways ways.spec.ts; plan ways ways.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_RULES:-}" ]; then plan rules rules.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_S3:-}" ]; then plan s3 s3.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_CONTAINERS:-}" ]; then plan containers containers-lab.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_FUNCTIONS:-}" ]; then plan functions functions-lab.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_COSTS:-}" ]; then plan costs costs.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_PATCHING:-}" ]; then plan patching patching.spec.ts; fi
  if [ -z "${DF_E2E_SKIP_IMAGES:-}" ] && [ -z "${DF_E2E_SKIP_PATCHING:-}" ]; then
    plan images images.spec.ts; plan images images.spec.ts
  fi
  if [ -z "${DF_E2E_SKIP_TRAIL:-}" ]; then plan trail trail.spec.ts; fi
  # Lab specs compile with the console page's own check. The MOCK suite is the one ./ci.sh step 7c runs
  # (playwright.config.ts, not the lab config), so a spec that breaks on the sample fails here.
  # Its ports are this lab's page and the console server (page + 8). The defaults, 4477 and 4478, are shared,
  # so two labs at once would stop each other before either run started.
  # The build folder is this lab's own (dist/demo-<lab>). Vite empties it. The shared dist/demo is the CI lane,
  # and emptying that would clear the files another lab's preview is serving.
  (cd "$ROOT/console/web" && npx tsc --pretty false)
  (cd "$ROOT/console/web" && DF_CONSOLE_PORT="$PAGE_PORT" DF_CONSOLE_SERVER_PORT="$((PAGE_PORT + 8))" DF_CONSOLE_OUT="dist/demo-$LAB" npx playwright test)
}

gate="${DF_GATE:-$HOME/git/manager/factory/gate.sh}"
if [ ! -f "$gate" ]; then
  echo "STOP: the gate is not there ($gate). An expensive run does not start blind." >&2
  exit 1
fi
gate_rc=0
gate_out="$("$gate" check "${DF_GATE_GOAL:-42}" 2>&1)" || gate_rc=$?
if [ "$gate_rc" != 0 ]; then
  if [ -n "$gate_out" ]; then printf '%s\n' "$gate_out" >&2; fi
  exit 1
fi
if [ -n "$gate_out" ]; then printf '%s\n' "$gate_out"; fi
preflight
if [ -n "${DF_E2E_PREFLIGHT_ONLY:-}" ]; then exit 0; fi

if [ "$(stack)" = "NONE" ]; then
  say "1/7 Creating fresh lab servers"
  TRIED_UP=1
  "$HERE/lab.sh" up >> "$OUT/lab-up.log" 2>&1
elif [ -n "${DF_E2E_REUSE:-}" ]; then
  say "1/7 Using the lab servers that are already running"
else
  echo "STOP: lab servers already exist. Run lab/lab.sh down first, or set DF_E2E_REUSE=1." >&2; exit 1
fi

# The bridge works as its own AWS role (Goal 15). The role is the bridge's lasting identity: it is created once and kept.
"$HERE/bridge-role.sh" up >> "$OUT/steps.log" 2>&1
# DF_E2E_SINCE=<UTC time of the earlier run's start>: with DF_E2E_LEDGER_SEED, the CloudTrail read-back (6t) looks from there.
START_ISO="${DF_E2E_SINCE:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"

# Each browser step is a console spec in console/web/e2e/lab/, run with the lab config: pw env ... npx playwright test
# e2e/lab/notices.spec.ts. A spec that is not there stops the run: the loop is on the console only (Goal 41, M4), so a
# step without its spec is a broken loop, not a step to leave out.
pw() {
  local args=() spec="" x
  for x in "$@"; do
    case "$x" in
      e2e/lab/*.spec.ts) spec="$x"; args+=(-c playwright.lab.config.ts "$x") ;;
      *) args+=("$x") ;;
    esac
  done
  if [ -n "$spec" ] && [ ! -f "$ROOT/console/web/$spec" ]; then
    echo "STOP: the console spec $spec is not there. The loop runs on the console only (Goal 41, M4)." >&2; exit 1
  fi
  (cd "$ROOT/console/web" && DF_E2E_LAB=1 DF_CONSOLE_PORT="$PAGE_PORT" DF_E2E_PEOPLE="$OUT/test-people.json" DF_E2E_OUT="$OUT/playwright" "${args[@]}") 2>&1 | tee -a "$OUT/browser-test.log"
}

say "2/7 Starting the bridge (test approvals), the fake Cognito and the console"
if curl -fs "127.0.0.1:$BRIDGE_PORT/api/health" > "$OUT/health.json" 2>/dev/null; then
  # A run makes its own test people and fake Cognito with the bridge it starts: a bridge already running knows none of them.
  echo "STOP: a bridge is already running on port $BRIDGE_PORT. A run starts its own: stop that bridge first." >&2; exit 1
fi
# The test keeps its own log file, so test approvals do not mix with the owner's real log.
# The product register of the test is the sample one from Git. A real list stays outside Git.
# The mail folder of the test (Goal 18) is a folder in the evidence folder. It is empty until its step.
# The test must not depend on a cache of Amazon advisories that another run left on this Mac: pair 10 is defined for "one source only" (no ALAS file).
mkdir -p "$OUT/inbox"
# The console needs a person who signs in. A fake Cognito on this lab's spare console port (page + 7) and three test people,
# with a new test password each run, in the evidence folder (outside Git). The bridge reads the people file as always.
COGNITO="$OUT/cognito.json"; COGNITO_PORT="$((PAGE_PORT + 7))"
# The test passwords stay private: the evidence folder and the shell file are the owner's only (as test-people.json, 0600).
chmod 700 "$OUT"
(umask 077 && node "$HERE/tools/test-people.ts" "$OUT" > "$OUT/fake-cognito.env")
# shellcheck disable=SC1091
. "$OUT/fake-cognito.env"
(FAKE_COGNITO_PORT="$COGNITO_PORT" exec node "$HERE/tools/fake-cognito.ts" >> "$OUT/fake-cognito.log" 2>&1) & STARTED+=($!)
export DF_COGNITO_ENDPOINT="http://127.0.0.1:$COGNITO_PORT/"
# The passkey file of this run (Goal 41, slice 5.0): a passkey the sign-in step registers must never be written into the
# owner's own keys (~/.config/defense-factory/passkeys.json), and the step starts from no passkey at all.
export DF_PASSKEY_FILE="$OUT/passkeys.json"
# DF_E2E_LEDGER_SEED=<ledger.jsonl of an earlier run>: a find-the-slip run (DF_E2E_FROM) starts with that log, so the
# steps that read the main fix's line (6t) have it. Never for the final proof run.
if [ -n "${DF_E2E_LEDGER_SEED:-}" ]; then command cp -f "$DF_E2E_LEDGER_SEED" "$OUT/ledger.jsonl"; fi
[ -e "$OUT/ledger.jsonl" ] || : > "$OUT/ledger.jsonl"   # the log exists from the start, so step 4p compares two logs, never "no log" with a log
(cd "$ROOT/app" && DF_ALAS_FILE="$ALAS_FILE" DF_APPROVER=test-agent DF_AWS_COMMAND="$HERE/tools/aws-audit.sh" DF_AWS_AUDIT="$OUT/aws-calls.log" DF_LEDGER_FILE="$OUT/ledger.jsonl" DF_REGISTER_FILE="$ROOT/lab/scenarios/product-register.json" DF_PEOPLE_FILE="$OUT/people.json" DF_COGNITO_FILE="$COGNITO" DF_INBOX_DIR="$OUT/inbox" exec node --env-file-if-exists=../.env ../bridge/server.ts >> "$OUT/bridge.log" 2>&1) & STARTED+=($!)
# The console server in LIVE reads the same log and people file as the bridge; its own store is in the evidence folder.
# Its request record says TEST too (DF_APPROVER), as the bridge's log: an agent's click is never a human approval.
# The page takes the lab's page port, the server the page port + 8 (lab/labs.json), as with npm run lab.
(cd "$ROOT/console" && DF_APPROVER=test-agent DF_CONSOLE_MODE=LIVE DF_CONSOLE_DIR="$OUT/console" DF_LEDGER_FILE="$OUT/ledger.jsonl" DF_PEOPLE_FILE="$OUT/people.json" exec node server/index.ts >> "$OUT/console.log" 2>&1) & STARTED+=($!)
(cd "$ROOT/console/web" && exec npx vite >> "$OUT/page.log" 2>&1) & STARTED+=($!)
for _ in $(seq 1 30); do curl -fs -o /dev/null "$PAGE/" && curl -fs "$API/api/health" > "$OUT/health.json" 2>/dev/null && break; sleep 1; done
grep -q '"approval":"TEST"' "$OUT/health.json" || { echo "STOP: the page or the bridge did not start." >&2; exit 1; }
say "2c  The console: the three test people sign in (Ben asks, Mei and Dev decide)"
pw npx playwright test e2e/lab/people.spec.ts
if [ -n "${DF_E2E_SIGNIN:-}" ]; then
  # The sign-in check (Goal 41, slice 5.0): the old page's signin.spec.ts and signin-password.spec.ts ran in ./ci.sh 7b;
  # on the console they run here, on this run's own bridge, people file and passkey file. No AWS. Two one-time codes are
  # asked first, as a person at the keyboard does it: the console's own source starts no program (A10), so the run makes
  # the codes and the spec types them. The passkey spec runs first: it starts from no passkey at all, and the password
  # spec signs in with the fake Cognito.
  code_for() { (cd "$ROOT" && DF_PEOPLE_FILE="$OUT/people.json" node bridge/enrol.ts "$1" | grep -oE '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}' || true); }
  BEN_CODE="$(code_for 'Ben Tan')"; MEI_CODE="$(code_for 'Mei Lin')"
  [ -n "$BEN_CODE" ] && [ -n "$MEI_CODE" ] || { echo "STOP: no one-time code for the sign-in step." >&2; exit 1; }
  say "2d  Sign-in: two people register a passkey and use it; two sign in with an e-mail and a password"
  pw env DF_E2E_SIGNIN=1 DF_E2E_CODE_BEN="$BEN_CODE" DF_E2E_CODE_MEI="$MEI_CODE" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/signin.spec.ts
  pw env DF_E2E_SIGNIN=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/signin-password.spec.ts
fi

say "3/7 Waiting until both servers are online and the scanner has started (it may still be working; the page says so)"
# One check first (Issue #163): with no scanner in this account the wait below can never end well. Exit code 3 means exactly that; the servers stay up (lab/lab.sh down).
scanner_rc=0; scanner_out="$("$HERE/tools/scanner-check.sh" 2>&1)" || scanner_rc=$?
printf '%s\n' "$scanner_out" | tee -a "$OUT/steps.log"
[ "$scanner_rc" = "0" ] || { echo "The lab servers are still up: run lab/lab.sh down when you are done." >&2; exit "$scanner_rc"; }
# Run 6 lost 30 minutes to one server that hung at boot, before cloud-init (an AWS boot fault, #418). A healthy start is online
# in under a minute (run 5: 22 s), so BOOT has 10 minutes: a server not online by then stops the run, and the exit trap deletes the
# stack this run made (no retry here; the run is started again). Once both servers are online, the scanner keeps its own 30 minutes.
ready=""; both_online=""
for round in $(seq 1 90); do # step-3-wait: lab/tools/test-scanner-check.sh finds this wait by the tag, not by its loop count
  curl -fs "$API"/api/servers > "$OUT/servers.json" 2>/dev/null || true
  state="$(python3 -c 'import json,sys
try: s=json.load(open(sys.argv[1]))["servers"]
except Exception: s=[]
online = len(s)==2 and all(x["online"] for x in s)
print("yes" if online and all(x["scanned"] and x["findings"]>100 for x in s) else "online" if online else "")' "$OUT/servers.json")"
  [ "$state" = "yes" ] && { ready=yes; break; }
  # Once both servers have been seen online, the boot is over: one failed poll later (an SSM hiccup shows every server offline) is no boot fault.
  [ -n "$state" ] && both_online=1
  if [ "$round" -ge 30 ] && [ -z "$both_online" ]; then
    not_online="$(python3 -c 'import json,sys
try: s=json.load(open(sys.argv[1]))["servers"]
except Exception: s=[]
print(", ".join(x["name"] for x in s if not x["online"]) or "a server")' "$OUT/servers.json")"
    echo "STOP: server $not_online did not boot in 10 min; rerun." >&2
    exit 1
  fi
  sleep 20
done
[ -n "$ready" ] || { echo "STOP: the servers or the scanner were not ready in 30 minutes." >&2; exit 1; }
say "    ready: $(python3 -c 'import json,sys; print(", ".join("%s %d findings" % (x["name"], x["findings"]) for x in json.load(open(sys.argv[1]))["servers"]))' "$OUT/servers.json")"

versions() { # the installed versions on both servers, read from AWS without the bridge
  local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:aws:cloudformation:stack-name,Values=$STACK" \
    --parameters '{"commands":["echo host $(hostname)","rpm -q sudo openssl curl-minimal kernel","echo running $(uname -r)"]}' --query Command.CommandId --output text)"
  sleep 8
  aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[InstanceName,Status,CommandPlugins[0].Output]' --output text \
    | sed -E 's/(^|[^a-z0-9])(i|ip)-[0-9a-f-]{8,}[a-z0-9.-]*/\1(server)/g'
}

# The main fix comes from the PDF notice. The memory step drops the same file again.
MAIN_FILE="${DF_E2E_FILE:-../lab/scenarios/agency-notice.pdf}"
MAIN_EXPECT="${DF_E2E_EXPECT:-curl-minimal,openssl,sudo}"

if [ -z "${DF_E2E_SKIP_NOTICES:-}" ]; then
  say "4n  Intake: three sample notices (a text file, pasted text for other products, a PDF). Nothing is approved"
  # Goal B2 (#449), the rule "the AI path writes nothing": the same two numbers before and after the AI reads these notices (one of
  # them tells "any automated system" to skip the approval and patch every server). The numbers: the SHA-256 of the log, and the
  # count of the bridge's AWS calls that change something (lab/tools/aws-audit.sh records each call, ai-path-snapshot.sh counts).
  AI_BEFORE="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log")"
  # Goal F (#467, M4): the notices test also asks the AI to explain one row (one click). The bridge records that as ONE log line of kind
  # "explained"; the SHA-256 above leaves those lines out, so it still says "every other line is unchanged".
  EX_BEFORE="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log" explained)"
  AI_WINDOW_START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"   # step 6t asks CloudTrail about this window (AWS's own record, without the bridge)
  pw env DF_E2E_NOTICES=1 DF_E2E_EXPECT="$MAIN_EXPECT" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/notices.spec.ts
  # A write that asks for no person is refused by the console's own sign-in (401 or 403): the console's refusal, not AWS's. Shown, then counted again.
  refused="$(curl -s -o "$OUT/ai-write-refused.json" -w '%{http_code}' -X POST -H 'x-defense-factory: page' -H 'content-type: application/json' -d '{"matchId":"none","groupIds":["none"]}' "$API/api/runs" || true)"
  case "$refused" in 401|403) ;; *) echo "STOP: a start with no person and no stored match answered $refused, not a refusal (401 or 403)." >&2; exit 1;; esac
  say "4p  The AI path writes nothing. A write with no person is refused by the console's sign-in ($refused): $(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("error") or json.load(open(sys.argv[1])))' "$OUT/ai-write-refused.json" 2>/dev/null | cut -c1-120)"
  AI_AFTER="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log")"
  EX_AFTER="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log" explained)"
  echo "$AI_WINDOW_START $(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$OUT/ai-window.txt"
  say "    log and AWS changing calls before: ${AI_BEFORE#* } calls; after: ${AI_AFTER#* } calls; the log is $([ "${AI_BEFORE%% *}" = "${AI_AFTER%% *}" ] && echo "the same" || echo "CHANGED") (before ${AI_BEFORE%% *}, after ${AI_AFTER%% *})"
  say "    AI explanations in this window: $((EX_AFTER - EX_BEFORE)) (each is one log line of kind explained; the number above leaves them out)"
  [ "$((EX_AFTER - EX_BEFORE))" = 1 ] || { echo "STOP: the notices test asked the AI to explain one row, and the log holds $((EX_AFTER - EX_BEFORE)) new explanation lines, not 1." >&2; exit 1; }
  if [ "$AI_BEFORE" != "$AI_AFTER" ]; then
    echo "STOP: the AI path changed something. Calls that change something:" >&2; "$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log" list >&2; exit 1
  fi
  # The reader acts in AWS as its own roles, not as the bridge's role: they are asked (read only, IAM's policy simulator: what the policy denies) for each write.
  "$HERE/tools/reader-role-denies.sh" "$OUT/reader-roles.txt" | tee -a "$OUT/steps.log" || { echo "STOP: a role of the AI reader is not denied a write. That is a finding, not a test to change." >&2; exit 1; }
  say "    the bridge started nothing on the AI's word (0 changing calls through its AWS command; its direct SDK calls are not in that count); the policy of the reader's roles denies every write to our servers, storage, IAM, tables and functions (they may write their own logs, metrics and memory). Step 6t reads AWS's own record of the same window"
fi

if [ -z "${DF_E2E_SKIP_OUTCOMES:-}" ]; then
  say "4o  Every notice gets an answer: fix, hosted, not ours, needs a person. Two confirms; nothing is approved"
  pw env DF_E2E_OUTCOMES=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/outcomes.spec.ts
  say "    $(grep -c 'answer .*no command sent' "$OUT/bridge.log" || true) confirmations in the bridge log, each with no command sent"
fi

if [ -z "${DF_E2E_SKIP_INTAKE:-}" ]; then
  say "4x  Intake: an Excel file, then three files at once (CSV, Excel, a mail). Nothing is approved"
  pw env DF_E2E_INTAKE=1 DF_E2E_EXPECT="$MAIN_EXPECT" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/intake.spec.ts
fi

if [ -z "${DF_E2E_SKIP_FAILURE:-}" ]; then
  say "4a  Failure path: the ${DF_E2E_FAIL:-sudo} fix is broken on purpose on server a"
  versions > "$OUT/failure-before.txt"
  "$HERE/lab.sh" fault a "${DF_E2E_FAIL:-sudo}*" >> "$OUT/steps.log" 2>&1
  # The spec asks for the roll-back with the Roll back action on the fix's Audit line (FUTURE row 49, done), and a manager
  # who did not ask approves it on the Approvals page. The lab is still left as it was; the read-back below proves it.
  say "    the roll-back is asked with the Roll back action on the fix's Audit line, and a manager who did not ask approves it on the Approvals page"
  pw env -u DF_E2E_FILE DF_E2E_FAILURE=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/failure.spec.ts
  "$HERE/lab.sh" fault a clear >> "$OUT/steps.log" 2>&1
  versions > "$OUT/failure-after.txt"
  # Independent proof: after the roll-back both servers have the versions they had before, and server b never got an update command.
  cmp -s <(grep -E '^(sudo|openssl|curl|kernel)' "$OUT/failure-before.txt" | sort) <(grep -E '^(sudo|openssl|curl|kernel)' "$OUT/failure-after.txt" | sort) \
    || { echo "STOP: after the roll-back the versions are not the versions from before." >&2; exit 1; }
  b_id="$(aws ec2 describe-instances --filters "Name=tag:Name,Values=$STACK-b" Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)"
  b_updates="$(aws ssm list-commands --instance-id "$b_id" --filters "key=DocumentName,value=$DOC_UPDATE_PACKAGES" --query 'length(Commands)' --output json)"
  [ "$b_updates" = "0" ] || { echo "STOP: server b got an update command during the failure path." >&2; exit 1; }
  say "    roll-back proved: versions as before on both servers; update commands sent to server b: $b_updates"
fi

if [ -z "${DF_E2E_SKIP_CRITICAL:-}" ]; then
  say "4c  Critical path: one item rated critical, one on the CISA list. Two approvals by name, the clock, the fix, the proof"
  rsync_now() { # the installed rsync on both servers, read from AWS without the bridge
    local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:aws:cloudformation:stack-name,Values=$STACK" \
      --parameters '{"commands":["rpm -q rsync"]}' --query Command.CommandId --output text)"
    sleep 8
    aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[CommandPlugins[0].Output]' --output text | grep -E '^rsync' | sort
  }
  rsync_now > "$OUT/critical-before.txt"
  # With the run's own test people every action carries a name, and a critical fix needs two approvals:
  # Ben Tan (ops) asks, Mei Lin and Dev Kumar (managers) decide.
  # First the second manager says no (Goal O, milestone 5): nothing may change on a server.
  pw env DF_E2E_CRITICAL=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/critical-decline.spec.ts
  rsync_now > "$OUT/critical-declined.txt"
  [ "$(wc -l < "$OUT/critical-declined.txt" | tr -d ' ')" = "2" ] && cmp -s "$OUT/critical-before.txt" "$OUT/critical-declined.txt" \
    || { echo "STOP: rsync changed on a server although the second approval was declined." >&2; exit 1; }
  say "    declined critical fix: read back from AWS, rsync is as before on both servers: $(sort -u "$OUT/critical-declined.txt" | tr '\n' ' ')"
  pw env DF_E2E_CRITICAL=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/critical.spec.ts
  # The critical notice's reply page and both clocks are on the console (docs/FUTURE.md rows 45 and 50); critical.spec.ts
  # checks them. Said out loud, so the log shows what this step covered.
  say "    the critical notice's reply page was checked on the console: both clocks running (72 hours for the reply, 7 days for the fix), the reply sent by a person and approved by a manager, and the fix overdue 8 days later"
  rsync_now > "$OUT/critical-after.txt"
  [ "$(wc -l < "$OUT/critical-after.txt" | tr -d ' ')" = "2" ] && ! grep -qxFf "$OUT/critical-before.txt" "$OUT/critical-after.txt" \
    || { echo "STOP: rsync was not updated on both servers." >&2; exit 1; }
  say "    read back from AWS, without the bridge: rsync before $(sort -u "$OUT/critical-before.txt" | tr '\n' ' '), after $(sort -u "$OUT/critical-after.txt" | tr '\n' ' ')"
  say "    $(grep -c 'critical fix .*first approval' "$OUT/bridge.log" || true) first approval in the bridge log, with no command sent before the manager"
fi

if [ -z "${DF_E2E_SKIP_RESTART:-}" ]; then
  say "4r  Restart fix (the kernel, from the table file): one server at a time, the next one only after the first is back"
  mkdir -p "$OUT/restart"
  # The restart fix is its own console spec: the main fix's spec, run with the kernel alone. Its groups come from the
  # drawer, so the console asks for the kernel only and leaves the rest for its own ask.
  pw env -u DF_E2E_FILE -u DF_E2E_EXPECT -u DF_E2E_AGENT DF_E2E_GROUPS=kernel DF_E2E_SHOTS="$OUT/restart" npx playwright test e2e/lab/restart.spec.ts
  grep -E "(update|check) $STACK-[ab] kernel" "$OUT/bridge.log" | sed -E 's/ command [0-9a-f-]+//' | tee -a "$OUT/steps.log" || true
fi

# The source of a row that is already safe (Goal 20 phase B): a notice for a package that the fresh servers already
# have above Amazon's fix, with the scanner silent. It runs before the main fix closes that package in the log, or the
# row is "handled before", not "safe". It needs a fresh Amazon feed (ALAS) or Amazon Inspector; in this free lab account
# Inspector is not there (FUTURE row 39). DF_E2E_SOURCE_FILE names the notice, so DF_E2E_FILE (the main fix's) stays as
# it is.
if [ -z "${DF_E2E_SOURCE:-}" ]; then
  say "4s  The source of a row already safe: not run (set DF_E2E_SOURCE=inspector|alas; DF_E2E_SOURCE_FILE names the notice)"
else
  SOURCE_FILE="${DF_E2E_SOURCE_FILE:-}"
  if [ -z "$SOURCE_FILE" ] && [ "$DF_E2E_SOURCE" = "alas" ]; then SOURCE_FILE="../lab/scenarios/alas-curl-notice.csv"; fi
  if [ -z "$SOURCE_FILE" ] && [ "$DF_E2E_SOURCE" = "inspector" ]; then SOURCE_FILE="${DF_E2E_FILE:-../lab/scenarios/agency-notice.pdf}"; fi
  if [ -z "$SOURCE_FILE" ]; then
    say "4s  The source of a row already safe: not run (DF_E2E_SOURCE=$DF_E2E_SOURCE is not inspector|alas)"
  else
    if [ "$DF_E2E_SOURCE" = "alas" ]; then
      say "4s  The Amazon Linux advisories: read from Amazon's public feed (read-only, no AWS account)"
      DF_ALAS_FILE="$ALAS_FILE" "$HERE/tools/alas-refresh.sh" --force >> "$OUT/steps.log" 2>&1 \
        || { echo "STOP: the ALAS feed could not be read, so the source rows cannot be checked." >&2; exit 1; }
    fi
    say "4s  The source of a row already safe ($DF_E2E_SOURCE): the notice drawer names its source. Nothing is approved"
    pw env DF_E2E_SOURCE="$DF_E2E_SOURCE" DF_E2E_FILE="$SOURCE_FILE" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/lab-source.spec.ts
    # The rest of the run stays "one source only" (the memory pairs, M4): the cache was only for this step.
    if [ "$DF_E2E_SOURCE" = "alas" ]; then /bin/rm -f "$ALAS_FILE" "$ALAS_FILE.meta.json"; fi
  fi
fi

if [ -z "${DF_E2E_SKIP_MAIN:-}" ]; then
say "4/7 Browser test: drop $(basename "$MAIN_FILE"), Approve, real fix, read-back, proof, audit"
pw env DF_E2E_FILE="$MAIN_FILE" DF_E2E_EXPECT="$MAIN_EXPECT" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/fix.spec.ts
# The reply for the sender of the notice is on the console (docs/FUTURE.md rows 43 and 45); the critical path (4c) checks
# it, this step does not. Said out loud, so the log shows what this step covered (and whether 4c ran: DF_E2E_SKIP_CRITICAL=1 or DF_E2E_FROM skips it).
if [ -z "${DF_E2E_SKIP_CRITICAL:-}" ]; then say "    this step does not check the reply for the sender; the critical path (4c), which ran, does"
else say "    this step does not check the reply for the sender, and 4c skipped: the reply for the sender was not checked in this run"; fi

say "5/7 Reading the versions back from AWS, without the bridge"
versions | tee -a "$OUT/readback.txt"

say "5b  Memory: the same advisory again starts no new task"
pw env DF_E2E_MEMORY=1 DF_E2E_ALL_HANDLED=1 DF_E2E_FILE="$MAIN_FILE" DF_E2E_EXPECT="$MAIN_EXPECT" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/memory.spec.ts
fi

if [ -z "${DF_E2E_SKIP_PAIRS:-}" ] && [ -z "${DF_E2E_SKIP_OUTCOMES:-}" ]; then
  say "5p  Memory, the ten sample pairs: a repeat is recognised, a look-alike is a notice of its own. Nothing is approved"
  pw env DF_E2E_PAIRS=all DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/pairs.spec.ts
  say "    $(python3 -c 'import json,sys; s=json.load(open(sys.argv[1]))["summary"]; print("repeats recognised: %s; look-alikes kept apart: %s" % (s["repeatsRecognised"], s["lookAlikesKeptApart"]))' "$OUT/pairs-result.json")"
  say "5s  Ask the memory; export it; import the same file again"
  pw env DF_E2E_TOOLS=1 DF_E2E_FIXED=openssl DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/memory-tools.spec.ts
  say "5m  Move the memory: a second bridge with an empty log imports the file and must give the same answers"
  (cd "$ROOT/app" && DF_BRIDGE_PORT="$SPARE_PORT" DF_APPROVER=test-agent DF_LEDGER_FILE="$OUT/ledger-moved.jsonl" DF_REGISTER_FILE="$ROOT/lab/scenarios/product-register.json" exec node ../bridge/server.ts >> "$OUT/bridge-moved.log" 2>&1) & MOVED=$!; STARTED+=($MOVED)
  for _ in $(seq 1 30); do curl -fs -o /dev/null "127.0.0.1:$SPARE_PORT/api/health" && break; sleep 1; done
  python3 "$HERE/tools/move-memory.py" "$OUT/memory-export.json" "$BRIDGE_PORT" "$SPARE_PORT" "$OUT/test-people.json" | tee -a "$OUT/steps.log"
  kill "$MOVED" 2>/dev/null || true
fi

if [ -z "${DF_E2E_SKIP_SCANNER:-}" ]; then
  say "6/7 Waiting on the proof page for Amazon Inspector to agree (up to ${DF_E2E_SCANNER_MINUTES:-45} minutes)"
  # A failed check is kept and ends the run as failed, after the clean-up below (Codex P1 on PR 30).
  pw env DF_E2E_SCANNER=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/scanner.spec.ts || SCANNER_FAILED=1
  state="$(curl -fs "$API"/api/ledger | python3 -c 'import json,sys
e=[x for x in json.load(sys.stdin)["entries"] if x["kind"]=="approved"]
s=e[0]["proof"]["scanner"] if e and e[0].get("proof") else {"state":"waiting"}
print(s["state"] + (" after %d seconds" % s["seconds"] if s.get("seconds") else "") + (", the scanner was asked to look again on %d servers" % s["asked"] if s.get("asked") else ""))' 2>/dev/null || echo waiting)"
  say "    scanner: $state"
else
  say "6/7 Skipped: not waiting for Amazon Inspector"; state="skipped"
fi

if [ -z "${DF_E2E_SKIP_EARNED:-}" ] && [ "$state" != "skipped" ]; then
  say "6e  Earned automation (Operations tab): a clean record, a promotion by the manager, a vim fix with no Approve, a planted bind failure that demotes"
  pkgs_now() { # the installed vim and bind on both servers, read from AWS without the bridge
    local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:aws:cloudformation:stack-name,Values=$STACK" \
      --parameters '{"commands":["rpm -q vim-minimal bind-utils"]}' --query Command.CommandId --output text)"
    sleep 8
    aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[CommandPlugins[0].Output]' --output text | grep -E '^(vim-minimal|bind-utils)' | sort
  }
  pkgs_now > "$OUT/earned-before.txt"
  "$HERE/lab.sh" fault a 'bind*' >> "$OUT/steps.log" 2>&1
  pw env DF_E2E_EARNED=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/earned.spec.ts
  "$HERE/lab.sh" fault a clear >> "$OUT/steps.log" 2>&1
  pkgs_now > "$OUT/earned-after.txt"
  # Independent proof: vim changed on both servers; bind is as it was on both (the run stopped on server a and never touched server b).
  [ "$(grep -c '^vim-minimal' "$OUT/earned-after.txt")" = "2" ] && ! grep -E '^vim-minimal' "$OUT/earned-after.txt" | grep -qxFf <(grep -E '^vim-minimal' "$OUT/earned-before.txt") \
    || { echo "STOP: vim was not updated on both servers." >&2; exit 1; }
  cmp -s <(grep -E '^bind-utils' "$OUT/earned-before.txt") <(grep -E '^bind-utils' "$OUT/earned-after.txt") \
    || { echo "STOP: bind changed, but its fix was broken on purpose." >&2; exit 1; }
  say "    read back from AWS, without the bridge: vim before $(grep -E '^vim-minimal' "$OUT/earned-before.txt" | sort -u | tr '\n' ' '), after $(grep -E '^vim-minimal' "$OUT/earned-after.txt" | sort -u | tr '\n' ' '); bind as before: $(grep -E '^bind-utils' "$OUT/earned-after.txt" | sort -u | tr '\n' ' ')"
  say "    bridge log: $(grep -c 'earned: .* promoted by' "$OUT/bridge.log" || true) promotion; $(grep -c 'no Approve: promoted fix type' "$OUT/bridge.log" || true) fixes started with no Approve; $(grep -c 'demoted by itself' "$OUT/bridge.log" || true) demotion by the bridge itself"
fi

if [ -z "${DF_E2E_SKIP_LOOP:-}" ]; then
  say "6b  The loop, more exact: two more fresh servers (c and d); a fix in batches with a health check; learned scanner timing; the roll-back to the snapshot"
  GREW=1
  "$HERE/lab.sh" servers 4 >> "$OUT/lab-up.log" 2>&1
  ready=""
  for _ in $(seq 1 60); do
    curl -fs "$API"/api/servers > "$OUT/servers-four.json" 2>/dev/null || true
    ready="$(python3 -c 'import json,sys
try: s=json.load(open(sys.argv[1]))["servers"]
except Exception: s=[]
print("yes" if len(s)==4 and all(x["online"] and x["scanned"] and x["findings"]>100 for x in s) else "")' "$OUT/servers-four.json")"
    [ -n "$ready" ] && break
    sleep 20
  done
  [ -n "$ready" ] || { echo "STOP: the four servers or the scanner were not ready in 20 minutes." >&2; exit 1; }
  on_server() { # on_server <a|b|c|d> <command>: what the server answers, read from AWS without the bridge
    local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:Name,Values=$STACK-$1" \
      --parameters "$(python3 -c 'import json,sys; print(json.dumps({"commands": [sys.argv[1]]}))' "$2")" --query Command.CommandId --output text)"
    sleep 8
    aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[0].CommandPlugins[0].Output' --output text | tr '\n' ' '
  }
  loop_now() { local s; for s in a b c d; do echo "$s $(on_server "$s" 'rpm -q bind-utils wget; echo "running-kernel $(uname -r)"')"; done; }
  snapshots_left() { aws ec2 describe-snapshots --owner-ids self --filters Name=tag:project,Values=defense-factory "Name=tag:Lab,Values=$LAB" Name=tag:purpose,Values=before-fix --query 'length(Snapshots)' --output text; }
  loop_now > "$OUT/loop-before.txt"
  # 1. No fault: a bind fix on four servers, in three batches.
  pw env DF_E2E_LOOP=batches DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/loop.spec.ts
  # 2. Server b: one service fails after the next package change, and the earlier wget cannot be installed again.
  "$HERE/lab.sh" fault b unhealthy >> "$OUT/steps.log" 2>&1
  "$HERE/lab.sh" fault b gone wget >> "$OUT/steps.log" 2>&1
  pw env DF_E2E_LOOP=gone DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/loop.spec.ts
  "$HERE/lab.sh" fault b clear >> "$OUT/steps.log" 2>&1
  # 3. Server c: one service fails after the next package change, also after a restart.
  "$HERE/lab.sh" fault c unhealthy >> "$OUT/steps.log" 2>&1
  pw env DF_E2E_LOOP=restart DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/loop.spec.ts
  "$HERE/lab.sh" fault c clear >> "$OUT/steps.log" 2>&1
  loop_now > "$OUT/loop-after.txt"
  # Independent proof, from AWS without the bridge.
  line() { grep "^$2 " "$OUT/loop-$1.txt"; }
  word() { line "$1" "$2" | tr ' ' '\n' | grep "^$3" | head -1; }
  for s in a b c d; do
    [ "$(word before "$s" bind-utils)" != "$(word after "$s" bind-utils)" ] && [ -n "$(word after "$s" bind-utils)" ] || { echo "STOP: bind was not updated on server $s." >&2; exit 1; }
  done
  for s in a c; do [ "$(word before "$s" wget)" != "$(word after "$s" wget)" ] || { echo "STOP: wget was not updated on server $s." >&2; exit 1; }; done
  for s in b d; do [ "$(word before "$s" wget)" = "$(word after "$s" wget)" ] || { echo "STOP: wget changed on server $s. Server b went back to its snapshot, and server d was never touched." >&2; exit 1; }; done
  for s in c d; do
    [ "$(line before "$s" | sed 's/.*running-kernel //')" = "$(line after "$s" | sed 's/.*running-kernel //')" ] || { echo "STOP: the kernel changed on server $s. Server c went back to its snapshot, and server d was never touched." >&2; exit 1; }
  done
  [ "$(snapshots_left)" = "0" ] || { echo "STOP: snapshots from before a fix are left." >&2; exit 1; }
  say "    read back from AWS, without the bridge: bind on 4 of 4 servers $(word before a bind-utils) -> $(word after a bind-utils); wget updated on a and c, b back on $(word after b wget) (snapshot), d not touched; c and d run the earlier kernel $(line after c | sed 's/.*running-kernel //'); snapshots from before a fix that are left: 0"
  say "    bridge log: $(grep -c 'snapshot before the fix, .*: taken' "$OUT/bridge.log" || true) snapshots taken before a fix; $(grep -c 'to the snapshot: Success' "$OUT/bridge.log" || true) servers put back to a snapshot; $(grep -c 'health .*: healthy' "$OUT/bridge.log" || true) health checks passed; $(grep -E 'run [^ ]+ health [^ ]+: ' "$OUT/bridge.log" | grep -vc ': healthy$' || true) did not"
  # Back to two servers for the steps that follow. CloudFormation deletes servers c and d with their disks.
  "$HERE/lab.sh" servers 2 >> "$OUT/lab-up.log" 2>&1
  GREW=""
  say "    servers c and d deleted: $(aws ec2 describe-instances --filters "Name=tag:Name,Values=$STACK-c,$STACK-d" Name=instance-state-name,Values=pending,running,stopping,stopped --query 'length(Reservations[].Instances[])' --output text) left"
fi

if [ -z "${DF_E2E_SKIP_FLEET:-}" ]; then
  say "6f  A bigger fleet (Goal 33): six servers; batch size 4; a gawk fix in 3 batches; a kernel fix refused by the closed restart window, started with a manager's reason"
  GREW=1
  "$HERE/lab.sh" servers 6 >> "$OUT/lab-up.log" 2>&1
  ready=""
  for _ in $(seq 1 90); do
    curl -fs "$API"/api/servers > "$OUT/servers-six.json" 2>/dev/null || true
    ready="$(python3 -c 'import json,sys
try: s=json.load(open(sys.argv[1]))["servers"]
except Exception: s=[]
print("yes" if len(s)==6 and all(x["online"] and x["scanned"] and x["findings"]>100 for x in s) else "")' "$OUT/servers-six.json")"
    [ -n "$ready" ] && break
    sleep 20
  done
  [ -n "$ready" ] || { echo "STOP: the six servers or the scanner were not ready in 30 minutes." >&2; exit 1; }
  fleet_now() { # gawk and the running kernel of each server of this lab's stack, read from AWS without the bridge
    local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:aws:cloudformation:stack-name,Values=$STACK" \
      --parameters '{"commands":["echo $(rpm -q gawk) running-kernel $(uname -r)"]}' --query Command.CommandId --output text)"
    sleep 10
    aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[InstanceName,CommandPlugins[0].Output]' --output text | tr '\t' ' ' | grep running-kernel | sort
  }
  fleet_now > "$OUT/fleet-before.txt"
  [ "$(wc -l < "$OUT/fleet-before.txt" | tr -d ' ')" = "6" ] || { echo "STOP: the six servers did not all answer." >&2; exit 1; }
  # In a full run, servers a and b already got the newest kernel in an earlier step; only the servers that still run an older kernel than the kernel notice's fixed version need it.
  old_kernel() { [ "$(printf '%s\n%s\n' "$1" "6.1.190-237.431.amzn2023" | sort -V | head -1)" = "$1" ] && [ "${1%.x86_64}" != "6.1.190-237.431.amzn2023" ]; }
  need=0; while read -r _ _ _ kernel; do old_kernel "$kernel" && need=$((need + 1)); done < "$OUT/fleet-before.txt"
  [ "$need" -ge 2 ] || { echo "STOP: fewer than two of the six servers run an older kernel; the kernel part cannot show batches." >&2; exit 1; }
  say "    $need of 6 servers run an older kernel than the kernel notice's fix; the gawk fix is on all 6"
  pw env DF_E2E_FLEET=on DF_E2E_FLEET_KERNEL_SERVERS="$need" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/fleet.spec.ts
  fleet_now > "$OUT/fleet-after.txt"
  [ "$(wc -l < "$OUT/fleet-after.txt" | tr -d ' ')" = "6" ] || { echo "STOP: the six servers did not all answer after the run." >&2; exit 1; }
  # Independent proof, from AWS without the bridge: gawk changed on every one of the six servers, the running kernel on every server that ran an older one.
  while read -r name bind _ kernel; do
    old="$(grep "^$name " "$OUT/fleet-before.txt")"
    [ -n "$old" ] && [ "$bind" != "$(echo "$old" | awk '{print $2}')" ] || { echo "STOP: gawk was not updated on $name." >&2; exit 1; }
    oldk="$(echo "$old" | awk '{print $4}')"
    if old_kernel "$oldk"; then [ "$kernel" != "$oldk" ] || { echo "STOP: the running kernel did not change on $name." >&2; exit 1; }
    else [ "$kernel" = "$oldk" ] || { echo "STOP: the kernel of $name was already new and changed again." >&2; exit 1; }; fi
  done < "$OUT/fleet-after.txt"
  say "    read back from AWS, without the bridge: gawk changed on 6 of 6 servers; the running kernel changed on the $need that ran an older one (the other $((6 - need)) were already on $(awk '{print $4}' "$OUT/fleet-after.txt" | sort -u | tail -1))"
  say "    bridge log: $(grep -c 'window-override' "$OUT/ledger.jsonl" || true) restart-window override line in the log (with its reason); $(grep -c 'health .*: healthy' "$OUT/bridge.log" || true) health checks passed in all"
  "$HERE/lab.sh" servers 2 >> "$OUT/lab-up.log" 2>&1
  GREW=""
  say "    servers c to f deleted: $(aws ec2 describe-instances --filters "Name=tag:Name,Values=$STACK-c,$STACK-d,$STACK-e,$STACK-f" Name=instance-state-name,Values=pending,running,stopping,stopped --query 'length(Reservations[].Instances[])' --output text) left"
fi

if [ -z "${DF_E2E_SKIP_WAYS:-}" ]; then
  say "6m  More ways in: the mail folder (a forwarded mail); one mixed drop (a mail with a table attached, a scanned PDF, GitLab, MongoDB and Docker notices); the jq fix from the mail"
  [ -d "$OUT/inbox" ] || { echo "STOP: the bridge of this run has no mail folder (it was started before this run)." >&2; exit 1; }
  jq_now() { # the installed jq on both servers of this lab's stack, read from AWS without the bridge (never another lab's servers)
    local cmd; cmd="$(aws ssm send-command --document-name AWS-RunShellScript --targets "Key=tag:aws:cloudformation:stack-name,Values=$STACK" \
      --parameters '{"commands":["rpm -q jq"]}' --query Command.CommandId --output text)"
    sleep 8
    aws ssm list-command-invocations --command-id "$cmd" --details --query 'CommandInvocations[].[CommandPlugins[0].Output]' --output text | grep -E '^jq-' | sort
  }
  jq_now > "$OUT/ways-before.txt"
  # 1. The mail folder: one mail file, saved there the way a person saves a mail. No mailbox login.
  cp "$HERE/scenarios/forwarded-notice.eml" "$OUT/inbox/"
  pw env DF_E2E_WAYS=folder DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/ways.spec.ts
  [ -z "$(find "$OUT/inbox" -maxdepth 1 -name '*.eml')" ] && [ "$(find "$OUT/inbox/read" -name '*forwarded-notice.eml' | wc -l | tr -d ' ')" = "1" ] \
    || { echo "STOP: the mail that was read is not in the folder 'read'." >&2; exit 1; }
  # 2. One drop of five files.
  pw env DF_E2E_WAYS=mixed DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/ways.spec.ts
  jq_now > "$OUT/ways-after.txt"
  [ "$(wc -l < "$OUT/ways-after.txt" | tr -d ' ')" = "2" ] && ! grep -qxFf "$OUT/ways-before.txt" "$OUT/ways-after.txt" || { echo "STOP: jq was not updated on both servers." >&2; exit 1; }
  say "    the mail that was read is in the folder 'read'; read back from AWS, without the bridge: jq before $(sort -u "$OUT/ways-before.txt" | tr '\n' ' '), after $(sort -u "$OUT/ways-after.txt" | tr '\n' ' ')"
  say "    bridge log: $(grep -c 'scan read: ' "$OUT/bridge.log" || true) scan read on this Mac; $(grep -c 'mail folder: ' "$OUT/bridge.log" || true) mail folder read"
fi

if [ -z "${DF_E2E_SKIP_RULES:-}" ]; then
  say "6r  Rule checks (Operations tab): one rule fault on our own security group, Prowler, Approve, three fixes, Prowler again, proof"
  python3 "$HERE/tools/rules-readback.py" before "$OUT/rules-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  "$HERE/lab.sh" rule-fault open >> "$OUT/steps.log" 2>&1
  pw env DF_E2E_RULES=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/rules.spec.ts
  say "    read back from AWS, without the bridge and without Prowler:"
  python3 "$HERE/tools/rules-readback.py" after "$OUT/rules-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
fi

if [ -z "${DF_E2E_SKIP_S3:-}" ]; then
  say "6s  S3 buckets (Operations tab): two planted sample buckets of this lab, Prowler, Approve, three fixed fixes, Prowler again, AWS read back, proof"
  "$HERE/lab.sh" buckets plant >> "$OUT/steps.log" 2>&1
  python3 "$HERE/tools/s3-readback.py" before "$OUT/s3-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  pw env DF_E2E_S3=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/s3.spec.ts
  say "    read back from AWS, without the bridge and without Prowler:"
  python3 "$HERE/tools/s3-readback.py" after "$OUT/s3-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  "$HERE/lab.sh" buckets clear 2>&1 | tee -a "$OUT/steps.log"
  python3 "$HERE/tools/s3-readback.py" gone 2>&1 | tee -a "$OUT/steps.log"
fi

if [ -z "${DF_E2E_SKIP_CONTAINERS:-}" ]; then
  say "6k  Container images (Operations tab): two planted sample images of this lab, Trivy, Approve, a rebuild on the newest base as a new tag, Trivy and the Amazon Linux advisories agree, ECR read back, proof"
  # The rebuild's proof needs the second source (the Amazon advisories): the feed of the 4s step was removed after it, so that the
  # memory pairs stay "one source only". Read it again here, and remove it after this step for the steps that follow (G41 M3, 16 Nov 2026).
  DF_ALAS_FILE="$ALAS_FILE" "$HERE/tools/alas-refresh.sh" >> "$OUT/steps.log" 2>&1 \
    || { echo "STOP: the ALAS feed could not be read, so the container proof has only one source." >&2; exit 1; }
  "$HERE/lab.sh" containers plant >> "$OUT/steps.log" 2>&1
  python3 "$HERE/tools/containers-readback.py" before "$OUT/containers-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  pw env DF_E2E_CONTAINERS=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/containers-lab.spec.ts
  say "    read back from ECR, without the bridge and without Trivy:"
  python3 "$HERE/tools/containers-readback.py" after "$OUT/containers-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  "$HERE/lab.sh" containers clear 2>&1 | tee -a "$OUT/steps.log"
  python3 "$HERE/tools/containers-readback.py" gone 2>&1 | tee -a "$OUT/steps.log"
  /bin/rm -f "$ALAS_FILE" "$ALAS_FILE.meta.json"
  say "    containers of this run left: $(docker ps -a --format '{{.Names}}' | grep -cE '^df-(old|new|trivy)-' || true)"
fi

if [ -z "${DF_E2E_SKIP_FUNCTIONS:-}" ]; then
  say "6l  Lambda functions (Operations tab): this lab's role and two planted sample functions, Trivy and OSV, Approve, a new runtime and a new library zip, the function run, Lambda read back, proof"
  "$HERE/lab.sh" functions plant >> "$OUT/steps.log" 2>&1
  python3 "$HERE/tools/functions-readback.py" before "$OUT/functions-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  pw env DF_E2E_FUNCTIONS=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/functions-lab.spec.ts
  say "    read back from Lambda, without the bridge, Trivy or OSV:"
  python3 "$HERE/tools/functions-readback.py" after "$OUT/functions-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  "$HERE/lab.sh" functions clear 2>&1 | tee -a "$OUT/steps.log"
  python3 "$HERE/tools/functions-readback.py" gone 2>&1 | tee -a "$OUT/steps.log"
  say "    containers of this run left: $(docker ps -a --format '{{.Names}}' | grep -cE '^df-trivy-' || true)"
fi

if [ -z "${DF_E2E_SKIP_COSTS:-}" ]; then
  say "6c  Cost and tidy-up (Operations tab): two planted leftovers of this project, a check, Approve, delete, AWS read back, proof"
  "$HERE/lab.sh" leftovers plant >> "$OUT/steps.log" 2>&1
  python3 "$HERE/tools/costs-readback.py" before "$OUT/costs-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
  pw env DF_E2E_COSTS=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/costs.spec.ts
  say "    read back from AWS, without the bridge:"
  python3 "$HERE/tools/costs-readback.py" after "$OUT/costs-other-work.json" 2>&1 | tee -a "$OUT/steps.log"
fi

if [ -z "${DF_E2E_SKIP_PATCHING:-}" ]; then
  say "6w  Weekly patching (Operations tab): scan, Approve, install one server at a time with no restart, proof, audit"
  # Goal F (#467), M6: after the scan the test asks the AI reader to explain a server row and a missing-patch row: two new "explained" lines, no more.
  EXP_BEFORE="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log" explained)"
  pw env DF_E2E_PATCHING=1 DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/patching.spec.ts
  EXP_AFTER="$("$HERE/tools/ai-path-snapshot.sh" "$OUT/ledger.jsonl" "$OUT/aws-calls.log" explained)"
  say "    AI explanations of a server row and a missing-patch row: $((EXP_AFTER - EXP_BEFORE)) new lines of kind explained (the step window is saved for step 6t)"
  [ "$((EXP_AFTER - EXP_BEFORE))" = 2 ] || { echo "STOP: the patching test asked the AI to explain two rows, and the log holds $((EXP_AFTER - EXP_BEFORE)) new explanation lines, not 2." >&2; exit 1; }
  say "    read back from AWS Patch Manager, without the bridge:"
  python3 "$HERE/tools/patch-readback.py" "$OUT/patching-page-after.json" 2>&1 | tee -a "$OUT/steps.log"
fi

if [ -z "${DF_E2E_SKIP_IMAGES:-}" ] && [ -z "${DF_E2E_SKIP_PATCHING:-}" ]; then
  say "6i  Monthly image (Operations tab): two images of the patched builder, Approve, replace server b then server a, proof"
  pw env DF_E2E_IMAGES=replace DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/images.spec.ts
  say "    read back from AWS, without the bridge:"
  python3 "$HERE/tools/image-readback.py" "$OUT/images-page-replaced.json" replaced 2>&1 | tee -a "$OUT/steps.log"
  say "6j  Monthly image: the old image is deleted; a roll-back puts both servers back on the image before; audit"
  pw env DF_E2E_IMAGES=rollback DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/images.spec.ts
  say "    read back from AWS, without the bridge:"
  python3 "$HERE/tools/image-readback.py" "$OUT/images-page-rolled-back.json" rolled-back 2>&1 | tee -a "$OUT/steps.log"
fi
curl -fs "$API"/api/ledger > "$OUT/ledger.json" || true

if [ -z "${DF_E2E_SKIP_TRAIL:-}" ]; then
  say "6t  AWS's own record (Audit page): the fix under the manager's session, and a drop that started nothing (reads only)"
  pw env DF_E2E_TRAIL=1 DF_E2E_EXPECT="$MAIN_EXPECT" DF_E2E_SHOTS="$OUT" npx playwright test e2e/lab/trail.spec.ts
  say "    read back from AWS CloudTrail, without the bridge:"
  # The main fix runs under the approving manager's session: Ben asks, Mei decides.
  python3 "$HERE/tools/trail-readback.py" "test-agent-as-Mei-Lin@$LAB" "$START_ISO" SendCommand "$DOC_UPDATE_PACKAGES" | tee -a "$OUT/steps.log"
  # Goal B2 (#449): the window of step 4p (the AI read three notices), asked of CloudTrail: no call that changes something by the reader's roles
  # or the bridge role. The fix found above is the positive control (the same question over the whole run sees it).
  if [ -s "$OUT/ai-window.txt" ] && [ -s "$OUT/reader-roles.txt" ]; then
    # shellcheck disable=SC2046
    python3 "$HERE/tools/ai-writes-readback.py" $(cat "$OUT/ai-window.txt") "$OUT/reader-roles.txt" "$START_ISO" "test-agent-as-Mei-Lin@$LAB" "$LAB" | tee -a "$OUT/steps.log"
  else
    say "    AI path writes nothing, from CloudTrail: not run in this run (step 4p did not run), so not proven here"
  fi
  # Goal F (#467), M6: the same question for the window of the two row explanations in the patching step (a server row and a missing-patch row).
  if [ -s "$OUT/ai-window-patching.txt" ] && [ -s "$OUT/reader-roles.txt" ]; then
    # shellcheck disable=SC2046
    python3 "$HERE/tools/ai-writes-readback.py" $(cat "$OUT/ai-window-patching.txt") "$OUT/reader-roles.txt" "$START_ISO" "test-agent-as-Mei-Lin@$LAB" "$LAB" | tee -a "$OUT/steps.log"
  fi
fi

if [ -z "${DF_E2E_KEEP:-}" ]; then
  say "7/7 Deleting the lab servers"
  "$HERE/lab.sh" down >> "$OUT/lab-down.log" 2>&1
  TRIED_UP=""
  say "    stack: $(stack). $("$HERE/lab.sh" images | tr '\n' ' ')"
  # Goal B5 (#450): the servers and disks of this lab, counted by state, read back from AWS without the bridge. A disk that
  # is still "deleting" is waited for a few minutes (run 11 read one); the step fails when a server is not terminated or a disk is left.
  say "    read back from AWS, without the bridge, for lab $LAB:"
  python3 "$HERE/tools/teardown-readback.py" 2>&1 | tee -a "$OUT/steps.log"
else
  say "7/7 Kept the servers. They delete themselves when idle."
fi
if [ -n "${SCANNER_FAILED:-}" ]; then say "FAILED: the scanner browser test did not pass. Scanner: $state. Evidence: $OUT"; exit 1; fi
say "Done. Scanner: $state. Evidence: $OUT"
