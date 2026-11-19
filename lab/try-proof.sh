#!/bin/bash
# Defense Factory: the whole hand trial of Goal B (docs/foundation/B-try.md, #469, #473) with no hands. It makes the lab servers, starts the
# lab console (lab/hand-trial.sh), plants the fault, drives the five clicks with Playwright in the installed Chrome (no browser download),
# clears the fault, runs the clean fix, stops the console, deletes the lab and reads it back. A full-page picture is saved after each step.
#
#   lab/try-proof.sh --lab validator                 Prints the test people and the steps, and starts nothing (exit 0).
#   lab/try-proof.sh --lab validator --run           The real run: it makes and deletes lab servers in the personal lab (profile lab).
#     --headed        Show the Chrome window (default: headless).
#     --out DIR       Where the pictures go: a new folder, which the run makes (default ~/Downloads/defense-factory/try-proof/<lab>-<time SGT>/).
#
# Result: <out>/01-setup-ready.png ... 12-audit-clean-no-rollback.png, STEPS.txt (each picture, its guide step, ok or MISSING; the readback;
# PASS or FAIL) and logs/. Exit 0 only when every picture is there and the readback says 0 servers and 0 disks.
# The lab name is required. "fixer" is refused (it is Amit's own lab for his own try).
# It only reads or stops what it started: its own console processes (by pid) and the lab stack that this run's own "lab.sh up" made. The
# teardown runs even when a step fails (the exit trap). A real Cognito and a real e-mail are never used: the six test people are on a
# fake sign-in on this Mac. They share one test password that is never in the repository: DF_TRIAL_PASSWORD from the environment, else
# ~/.config/defense-factory/trial.env, else a random one (lab/tools/test-people.ts --trial). It is printed at the start.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
die() { echo "STOP: $*" >&2; exit 2; }
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }
say() { echo "$(sgt) SGT $*"; }

LAB_ARG=""; RUN=""; HEADED=""; OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --lab) [ $# -ge 2 ] || die "--lab needs a lab name."; LAB_ARG="$2"; shift 2 ;;
    --run) RUN=1; shift ;;
    --headed) HEADED=1; shift ;;
    --out) [ $# -ge 2 ] || die "--out needs a folder."; OUT="$2"; shift 2 ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) die "unknown option $1. Use --lab <name> [--run] [--headed] [--out DIR]." ;;
  esac
done
[ -n "$LAB_ARG" ] || die "name the lab: lab/try-proof.sh --lab validator [--run]. (The lab is a parameter; there is no default.)"
[ "$LAB_ARG" != "fixer" ] || die "the lab 'fixer' is Amit's own, for his own try. Use another lab, for example --lab validator."
export DF_LAB_NAME="$LAB_ARG"
export AWS_PROFILE="${DF_LAB_PROFILE:-lab}" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
NAMES="$(node "$HERE/tools/lab-name.ts" shell)" || die "lab $LAB_ARG is not in lab/labs.json."
eval "$NAMES"
export DF_LAB_NAME="$LAB" DF_LAB_STACK="$STACK" DF_PAGE_PORT="$PAGE_PORT" DF_BRIDGE_PORT="$BRIDGE_PORT"
[ "$LAB" != "fixer" ] || die "the lab 'fixer' is Amit's own."

# The test people, printed first. They come from the same program that makes them for the console, into a folder of this run.
TMP="$(mktemp -d)"
node "$HERE/tools/test-people.ts" "$TMP" --trial > /dev/null || die "could not make the test people."
echo "Test people (a FAKE sign-in on this Mac only; test only, never a real account, no real e-mail):"
python3 - "$TMP/test-people.json" <<'PY'
import json, sys
for p in json.load(open(sys.argv[1]))["people"]:
    print(f'  {p["name"]:<10} {p["role"]:<8} {p["email"]:<26} password {p["password"]}')
PY
# Decided once here, so that hand-trial.sh (which reads DF_TRIAL_PASSWORD first) sets up the very password that was printed.
DF_TRIAL_PASSWORD="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["people"][0]["password"])' "$TMP/test-people.json")" || die "could not read the test password."
export DF_TRIAL_PASSWORD
/bin/rm -rf "$TMP"
echo "Askers (ops) ask to fix; managers approve. Amit asks and Kishore approves in this run."
echo
echo "Steps (lab/try-steps.tsv; docs/foundation/B-try.md):"
grep -v '^#' "$HERE/try-steps.tsv" | awk -F'\t' 'NF>=3 { printf "  %-26s %-15s %s\n", $1".png", $2, $3 }'
echo

if [ -z "$RUN" ]; then
  echo "Nothing was started. Add --run to do it: it makes lab $LAB's servers in the personal lab (AWS profile $AWS_PROFILE), runs the trial,"
  echo "and deletes them again. Pictures go to ${OUT:-~/Downloads/defense-factory/try-proof/$LAB-<time SGT>}."
  exit 0
fi

RUN_ID="$LAB-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S)"
[ -n "$OUT" ] || OUT="$HOME/Downloads/defense-factory/try-proof/$RUN_ID"
# One run owns its folder: a plain mkdir fails when the folder is there, so an earlier run's logs (a stale "Creating <stack>." line would make
# teardown delete a stack this run did not make) and a second run started in the same second can never share it.
mkdir -p "$(dirname "$OUT")" || die "cannot make the folder of $OUT."
mkdir "$OUT" 2>/dev/null || die "$OUT already exists. Use a new folder (or leave --out out)."
mkdir "$OUT/logs" || die "cannot make $OUT/logs."
LOGS="$OUT/logs"

TRIED_UP=""; HT_PID=""; HT_OUT=""; RESULT="FAIL"; WHY="the run stopped before it finished"; READBACK=""; DOWN_DONE=""
made_stack() { [ -n "$TRIED_UP" ] && grep -q "^Creating $STACK\\. " "$LOGS/lab-up.log" 2>/dev/null; }
stack() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }

# STEPS.txt: each picture of the table, whether it is there, and how the run ended. Written at the end, and by the trap on a failure.
write_steps() {
  {
    echo "Goal B try, run $RUN_ID (lab $LAB, personal lab, profile $AWS_PROFILE)"
    echo "Test people: Amit, Deepika, Derek (ops); Kishore, Jeremy, Sarwanand (managers); one test password, printed at the start of the run; fake sign-in, test only."
    echo "Result: $RESULT${WHY:+ ($WHY)}"
    echo
    grep -v '^#' "$HERE/try-steps.tsv" | while IFS=$'\t' read -r pic step what; do
      [ -n "$pic" ] || continue
      if [ -f "$OUT/$pic.png" ]; then st=ok; else st=MISSING; fi
      printf '%-8s %-24s %-15s %s\n' "$st" "$pic.png" "$step" "$what"
    done
    echo
    echo "Teardown readback (read from AWS without the bridge):"
    if [ -n "$READBACK" ]; then printf '%s\n' "$READBACK" | sed 's/^/  /'; else echo "  not read (the lab was not made by this run, or the run stopped first)"; fi
  } > "$OUT/STEPS.txt"
}

# Only the console processes this run started (hand-trial.sh and, when it left the console up, the pids it printed), then the stack
# this run's own "lab.sh up" made. Never a name match.
stop_console() {
  [ -n "$HT_PID" ] || return 0
  kill "$HT_PID" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$HT_PID" 2>/dev/null || break; sleep 1; done
  # hand-trial.sh leaves its console up on a missed deadline and prints "kill <pids>": those are its own pids.
  pids="$(sed -n 's/.*Stop it with: kill //p' "$LOGS/hand-trial.log" 2>/dev/null | tail -1)"
  for pid in $pids; do case "$pid" in *[!0-9]*|"") ;; *) kill "$pid" 2>/dev/null || true ;; esac; done
  HT_PID=""
}
teardown() {
  stop_console
  if made_stack && [ -z "$DOWN_DONE" ]; then
    say "Deleting the lab servers this run made"
    down_rc=0
    "$HERE/lab.sh" down >> "$LOGS/lab-down.log" 2>&1 || down_rc=$?
    DOWN_DONE=1
    [ "$down_rc" = 0 ] || say "    lab down did not finish (exit $down_rc): run lab/lab.sh down"
    say "    stack: $(stack)"
    READBACK="$(python3 "$HERE/tools/teardown-readback.py" 2>&1)"; rb=$?
    printf '%s\n' "$READBACK" | tee -a "$LOGS/steps.log"
    if [ "$rb" != 0 ] || ! printf '%s' "$READBACK" | grep -q "lab $LAB: 0 servers left, 0 disks left\\."; then
      RESULT="FAIL"; WHY="the teardown readback did not say 0 servers and 0 disks"; return 1
    fi
    [ "$(stack)" = "NONE" ] || { RESULT="FAIL"; WHY="the stack is not gone"; return 1; }
    # The readback looks at servers and disks only: a down that failed after the stack went (snapshots, images, the lock) is still a failure.
    if [ "$down_rc" != 0 ]; then
      RESULT="FAIL"; WHY="lab.sh down failed (exit $down_rc, see $LOGS/lab-down.log): snapshots, images or the lock may be left. Run lab/lab.sh down"; return 1
    fi
  fi
  return 0
}
cleanup() {
  rc=$?
  trap - EXIT
  teardown || rc=1
  if [ "$rc" != 0 ] && [ "$RESULT" = "PASS" ]; then RESULT="FAIL"; fi
  if ! write_steps; then RESULT="FAIL"; WHY="could not write $OUT/STEPS.txt"; rc=1; fi
  say "$RESULT${WHY:+: $WHY}. Pictures and STEPS.txt: $OUT"
  exit "$rc"
}
trap cleanup EXIT
trap 'WHY="stopped by a signal"; exit 130' INT TERM

fail() { WHY="$*"; echo "STOP: $*" >&2; exit 1; }

say "Goal B try, lab $LAB (stack $STACK). Pictures: $OUT"
[ "$(stack)" = "NONE" ] || fail "lab servers already exist (stack $STACK). This run never reuses or deletes a stack it did not make. Run lab/lab.sh down for lab $LAB first."

say "1/6 Making the lab servers (about 5 to 10 minutes)"
TRIED_UP=1
"$HERE/lab.sh" up >> "$LOGS/lab-up.log" 2>&1 || fail "lab.sh up failed (see $LOGS/lab-up.log)."

scanner_rc=0; scanner_out="$("$HERE/tools/scanner-check.sh" 2>&1)" || scanner_rc=$?
printf '%s\n' "$scanner_out" | tee -a "$LOGS/steps.log"
[ "$scanner_rc" = 0 ] || fail "the scanner is not available in this account (scanner-check exit $scanner_rc)."

say "2/6 Starting the lab console with the six test people (lab/hand-trial.sh), and waiting until the servers are ready"
"$HERE/hand-trial.sh" > "$LOGS/hand-trial.log" 2>&1 &
HT_PID=$!
ready=""
for _ in $(seq 1 $(( (${DF_TRIAL_READY_MINUTES:-20} + 5) * 60 / ${DF_TRY_POLL:-10} ))); do
  if grep -q 'ready: 2 servers online' "$LOGS/hand-trial.log" 2>/dev/null; then ready=1; break; fi
  kill -0 "$HT_PID" 2>/dev/null || break
  sleep "${DF_TRY_POLL:-10}"
done
HT_OUT="$(sed -n 's/^  Logs and the people file: //p' "$LOGS/hand-trial.log" | head -1)"
[ -n "$ready" ] || fail "the console or the servers were not ready (see $LOGS/hand-trial.log)."
[ -f "$HT_OUT/test-people.json" ] || fail "no test-people.json in the console's folder ($HT_OUT)."

pw() { # pw <part> : one part of the trial, in the installed Chrome, on this lab's console
  local part="$1"; shift
  (cd "$ROOT/console/web" && DF_E2E_LAB=1 DF_TRY_PROOF=1 DF_TRY_PART="$part" DF_TRY_OUT="$OUT" DF_CONSOLE_PORT="$PAGE_PORT" \
    DF_E2E_PEOPLE="$HT_OUT/test-people.json" DF_E2E_OUT="$LOGS/playwright-part$part" \
    npx playwright test -c playwright.lab.config.ts e2e/lab/try-proof.spec.ts ${HEADED:+--headed} "$@") 2>&1 | tee -a "$LOGS/browser-test.log"
  return "${PIPESTATUS[0]}"
}

say "3/6 Planting the fault on server a (sudo)"
planted=""
for _ in $(seq 1 12); do
  if "$HERE/lab.sh" fault a 'sudo*' > "$LOGS/fault-set.out" 2>&1 && grep -q 'fault-set' "$LOGS/fault-set.out"; then planted=1; break; fi
  say "    the server is not ready for the fault yet; trying again in ${DF_TRY_RETRY:-30} s"; sleep "${DF_TRY_RETRY:-30}"
done
cat "$LOGS/fault-set.out" >> "$LOGS/steps.log"
[ -n "$planted" ] || fail "the fault was not set on server a (see $LOGS/fault-set.out)."

say "4/6 Part 1: the fix that stops, and its roll-back (steps 1 to 3)"
pw 1 || fail "Part 1 failed (see $LOGS/browser-test.log; pictures so far are in $OUT)."

say "5/6 Clearing the fault, then Part 2: the clean fix (steps 4 and 5)"
"$HERE/lab.sh" fault a clear > "$LOGS/fault-clear.out" 2>&1; cat "$LOGS/fault-clear.out" >> "$LOGS/steps.log"
grep -q 'fault-cleared' "$LOGS/fault-clear.out" || fail "the fault was not cleared (see $LOGS/fault-clear.out)."
pw 2 || fail "Part 2 failed (see $LOGS/browser-test.log; pictures so far are in $OUT)."

say "6/6 Stopping the console, deleting the lab and reading it back"
teardown || exit 1
[ -n "$READBACK" ] || fail "the lab was not deleted and read back by this run (its \"Creating <stack>.\" line is not in $LOGS/lab-up.log)."
missing=0
while IFS=$'\t' read -r pic _; do [ -n "$pic" ] && { [ -f "$OUT/$pic.png" ] || { echo "MISSING: $pic.png" >&2; missing=1; }; }; done < <(grep -v '^#' "$HERE/try-steps.tsv")
[ "$missing" = 0 ] || fail "a picture is missing."
RESULT="PASS"; WHY=""
exit 0
