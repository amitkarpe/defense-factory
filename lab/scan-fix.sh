#!/bin/bash
# Defense Factory: Goal C, milestones 4 and 5 (#444). A real fix closes exactly one scanner finding, with nobody clicking.
#
#   lab/scan-fix.sh --lab main --pkg curl-minimal            Prints the plan and starts nothing (exit 0).
#   lab/scan-fix.sh --lab main --pkg curl-minimal --run      The real run, in the personal lab (profile lab).
#     --out DIR   Where the evidence goes: a new folder (default ~/.AGENTS-temp/defense-factory/c-m4/<lab>-<time SGT>/).
#     --keep      Goal D M4: run every step but SKIP the teardown; print what is left up (stack, console pid) and write it to DIR/kept.txt.
#   lab/scan-fix.sh --lab main --teardown --out DIR          Tears down a lab that --keep left (only a stack that run made, DIR/kept.txt) and reads it back.
#
# Steps: make the lab (two servers) unless its stack is already there -> start the lab console (lab/hand-trial.sh) -> run the `scan-oss` document
# on server a with no CVE asked (every finding, of every rating, with or without a fix) and save the answer -> drop that answer alone on the
# Notice page, Record, ask for the one package group, approve once, the real fix runs, the Audit line names it
# (console/web/e2e/lab/scan-fix.spec.ts) -> scan again -> diff the two answers: exactly the rows of that package are gone -> delete the lab
# and read it back (only a stack this run made). The teardown runs even when a step fails. Not part of lab/e2e.sh: it is its own run.
# Goal C M5: before the teardown the same console reads scan-before and scan-after on the Notice page, light and dark (REAL-5-*.png): that package's group is gone, the others stay (picked-rescan.txt).
# Evidence: scan-before.txt, scan-after.txt, diff.txt, picked.txt (the Audit line and its proof), picked-rescan.txt, REAL-*.png, STEPS.txt, logs/.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
die() { echo "STOP: $*" >&2; exit 2; }
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }
say() { echo "$(sgt) SGT $*"; }

LAB_ARG=""; PKG=""; RUN=""; OUT=""; KEEP=""; TEARDOWN=""
while [ $# -gt 0 ]; do
  case "$1" in
    --lab) [ $# -ge 2 ] || die "--lab needs a lab name."; LAB_ARG="$2"; shift 2 ;;
    --pkg) [ $# -ge 2 ] || die "--pkg needs a package name."; PKG="$2"; shift 2 ;;
    --run) RUN=1; shift ;;
    --keep) KEEP=1; shift ;;
    --teardown) TEARDOWN=1; shift ;;
    --out) [ $# -ge 2 ] || die "--out needs a folder."; OUT="$2"; shift 2 ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) die "unknown option $1. Use --lab <name> --pkg <package> [--run] [--keep] [--out DIR], or --lab <name> --teardown --out DIR." ;;
  esac
done
[ -n "$LAB_ARG" ] || die "name the lab: lab/scan-fix.sh --lab main --pkg curl-minimal [--run]."
[ "$LAB_ARG" != "fixer" ] || die "the lab 'fixer' is Amit's own. Use another lab."
[ -n "$PKG" ] || [ -n "$TEARDOWN" ] || die "name the package whose group is fixed (a low-risk one that needs no restart): --pkg curl-minimal."
case "$PKG" in *[!A-Za-z0-9._+-]*) die "$PKG is not a package name." ;; esac
export DF_LAB_NAME="$LAB_ARG"
export AWS_PROFILE="${DF_LAB_PROFILE:-lab}" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
eval "$(node "$HERE/tools/lab-name.ts" shell)" || die "lab $LAB_ARG is not in lab/labs.json."
export DF_LAB_NAME="$LAB" DF_LAB_STACK="$STACK" DF_PAGE_PORT="$PAGE_PORT" DF_BRIDGE_PORT="$BRIDGE_PORT"

[ -z "$TEARDOWN" ] || [ -z "$KEEP$RUN" ] || die "--teardown stands alone (with --lab and --out)."
if [ -z "$RUN" ] && [ -z "$TEARDOWN" ]; then
  echo "Nothing was started. Add --run to scan lab $LAB's server a, fix the group of $PKG through the console, scan again and diff."
  exit 0
fi

RUN_ID="$LAB-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S)"
STEPS="STEPS.txt"
OWN=""; HT_PID=""; RESULT="FAIL"; WHY="the run stopped before it finished"; READBACK=""
if [ -n "$TEARDOWN" ]; then
  # The folder and kept.txt are what a --keep run left: only the stack that run made, and only its console pid (if it still is a hand-trial.sh).
  [ -n "$OUT" ] && [ -f "$OUT/kept.txt" ] || die "--teardown needs --out DIR of a --keep run (DIR/kept.txt)."
  [ "$(sed -n 's/^lab=//p' "$OUT/kept.txt")" = "$LAB" ] || die "$OUT/kept.txt is not the lab $LAB."
  [ "$(sed -n 's/^own=//p' "$OUT/kept.txt")" = "1" ] && OWN=1
  kp="$(sed -n 's/^hand_trial_pid=//p' "$OUT/kept.txt")"
  case "$kp" in ""|*[!0-9]*) ;; *) ps -p "$kp" -o command= 2>/dev/null | grep -q 'hand-trial.sh' && HT_PID="$kp" ;; esac
  STEPS="STEPS-teardown.txt"; RUN_ID="$LAB-teardown-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S)"
else
  [ -n "$OUT" ] || OUT="$HOME/.AGENTS-temp/defense-factory/c-m4/$RUN_ID"
  mkdir -p "$(dirname "$OUT")" && mkdir "$OUT" 2>/dev/null || die "$OUT already exists or cannot be made. Use a new folder."
  mkdir "$OUT/logs"
fi
LOGS="$OUT/logs"; mkdir -p "$LOGS"
# NONE only when CloudFormation says the stack does not exist; any other error is UNKNOWN (never read as "gone").
stack() {
  local r; r="$(aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>&1)" && { echo "$r"; return 0; }
  case "$r" in *"does not exist"*) echo NONE ;; *) echo UNKNOWN ;; esac
}

# Only a stack this run made is deleted, and only the console process this run started (by pid).
teardown() {
  if [ -n "$HT_PID" ]; then
    kill "$HT_PID" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$HT_PID" 2>/dev/null || break; sleep 1; done
    HT_PID=""
  fi
  # hand-trial.sh leaves its console up on a missed deadline and prints "Stop it with: kill <pids>" (its own children; the pid kept in kept.txt is only the parent,
  # which has ended by then). Kill those too, also when no parent pid was kept (--teardown of a --keep run that missed its deadline).
  "$HERE/tools/kill-started.sh" "$LOGS/hand-trial.log"
  [ -n "$OWN" ] || return 0
  say "Deleting the lab servers this run made"
  "$HERE/lab.sh" down >> "$LOGS/lab-down.log" 2>&1 || say "    lab down did not finish: run lab/lab.sh down"
  READBACK="stack: $(stack) | $(python3 "$HERE/tools/teardown-readback.py" 2>&1 | tail -1)"
  say "    $READBACK"
  OWN=""
  case "$READBACK" in "stack: NONE | "*"0 servers left, 0 disks left"*) ;; *) RESULT="FAIL"; WHY="the teardown readback was not NONE and 0 servers"; return 1 ;; esac
}
cleanup() {
  rc=$?; trap - EXIT
  if [ -n "$KEEP" ]; then
    # Goal D M4: nothing is deleted and nothing is stopped: the caller (lab/two-accounts.sh) tears it down with --teardown.
    printf 'lab=%s\nstack=%s\nown=%s\nhand_trial_pid=%s\npage_port=%s\nbridge_port=%s\nlogs=%s\n' "$LAB" "$STACK" "${OWN:-0}" "$HT_PID" "$PAGE_PORT" "$BRIDGE_PORT" "$HT_OUT" > "$OUT/kept.txt"
    say "KEPT UP: stack $STACK (made by this run: ${OWN:-0}), console pid ${HT_PID:-none}, page $PAGE_PORT, bridge $BRIDGE_PORT. Tear down: lab/scan-fix.sh --lab $LAB --teardown --out $OUT"
  else
    teardown || rc=1
  fi
  [ "$rc" = 0 ] || RESULT="FAIL"
  printf 'Goal C M4 scan-fix, run %s (lab %s, package %s)\nResult: %s%s\nTeardown readback: %s\n' "$RUN_ID" "$LAB" "$PKG" "$RESULT" "${WHY:+ ($WHY)}" "${READBACK:-${KEEP:+kept up, not torn down}}" > "$OUT/$STEPS"
  say "$RESULT${WHY:+: $WHY}. Evidence: $OUT"
  exit "$rc"
}
trap cleanup EXIT
trap 'WHY="stopped by a signal"; exit 130' INT TERM
fail() { WHY="$*"; echo "STOP: $*" >&2; exit 1; }
HT_OUT=""

if [ -n "$TEARDOWN" ]; then
  say "Teardown of the kept lab $LAB"
  teardown || exit 1
  mv "$OUT/kept.txt" "$OUT/kept.txt.done" # used once: a second --teardown on this folder stops, so it can never delete a newer stack of the same name
  RESULT="PASS"; WHY=""
  exit 0
fi

# Goal D: before anything is made, one read-only look at everything this run needs (network, route to Systems Manager, instance profile, image, quota, ports).
# A gap is a STOP with the whole list, so a run never fails one missing piece at a time.
say "0/6 Preflight (read-only): everything this run needs, listed at once"
"$HERE/preflight.sh" > "$LOGS/preflight.log" 2>&1 && pf=0 || pf=$?
sed 's/^/    /' "$LOGS/preflight.log"
[ "$pf" = 0 ] || fail "the preflight found a gap (list above, and in $LOGS/preflight.log). Nothing was made."

st0="$(stack)"
[ "$st0" != "UNKNOWN" ] || fail "the stack $STACK could not be read (not a missing stack: a permission or network error). Nothing was made."
if [ "$st0" = "NONE" ]; then
  say "1/6 Making the lab servers (5 to 10 minutes)"
  OWN=1
  "$HERE/lab.sh" up >> "$LOGS/lab-up.log" 2>&1 || fail "lab.sh up failed (see $LOGS/lab-up.log)."
else
  say "1/6 The stack $STACK is already there: it is reused and left in place (lab/lab.sh down deletes it)"
fi

say "2/6 Starting the lab console (lab/hand-trial.sh) and waiting until the servers are ready"
"$HERE/hand-trial.sh" > "$LOGS/hand-trial.log" 2>&1 &
HT_PID=$!
ready=""
for _ in $(seq 1 150); do
  grep -q 'ready: 2 servers online' "$LOGS/hand-trial.log" 2>/dev/null && { ready=1; break; }
  kill -0 "$HT_PID" 2>/dev/null || break
  sleep 10
done
[ -n "$ready" ] || fail "the console or the servers were not ready (see $LOGS/hand-trial.log)."
HT_OUT="$(sed -n 's/^  Logs and the people file: //p' "$LOGS/hand-trial.log" | head -1)"
[ -f "$HT_OUT/test-people.json" ] || fail "no test-people.json in $HT_OUT."

SERVER_A="$(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=tag:Name,Values=$STACK-a" Name=instance-state-name,Values=running \
  --query 'Reservations[0].Instances[0].InstanceId' --output text 2>/dev/null)"
case "$SERVER_A" in i-*) ;; *) fail "server a was not found." ;; esac

# One run of the scan document on server a with no CVE asked: the answer is saved as it is.
scan() { # scan <file>
  local cid st
  cid="$(aws ssm send-command --document-name "$STACK-scan-oss" --instance-ids "$SERVER_A" --parameters 'Cves=[""]' --comment "defense-factory scan-fix $RUN_ID" \
    --query 'Command.CommandId' --output text)" || return 1
  for _ in $(seq 1 90); do
    sleep 10
    st="$(aws ssm get-command-invocation --command-id "$cid" --instance-id "$SERVER_A" --query Status --output text 2>/dev/null)" || continue
    case "$st" in Success) break ;; Failed|Cancelled|TimedOut) return 1 ;; esac
  done
  [ "$st" = "Success" ] || return 1
  aws ssm get-command-invocation --command-id "$cid" --instance-id "$SERVER_A" --query StandardOutputContent --output text > "$1" || return 1
  grep -q '^oss-end ' "$1"
}

say "3/6 Scan on server a, no CVE asked"
scan "$OUT/scan-before.txt" || fail "the scan did not give a whole answer (see $OUT/scan-before.txt)."
say "    $(head -1 "$OUT/scan-before.txt"); $(grep -c '^oss-finding ' "$OUT/scan-before.txt") rows; $(grep '^oss-capped' "$OUT/scan-before.txt" || echo 'not capped')"
grep -q "^oss-finding [^ ]* [^ ]* $PKG " "$OUT/scan-before.txt" || fail "the scan names no finding of $PKG: pick another package."
# A critical group (or a known-exploited CVE) needs a second manager: the one approval of this run would never start the fix.
if grep -q "^oss-finding [^ ]* CRITICAL $PKG " "$OUT/scan-before.txt"; then fail "$PKG has a CRITICAL finding: it needs a second approval, and this run gives one. Pick a package with HIGH findings only."; fi

say "4/6 The console: drop the answer, Record, ask for the group of $PKG, approve, the real fix runs, the Audit line"
(cd "$ROOT/console/web" && DF_E2E_LAB=1 DF_SCANFIX=1 DF_SCANFIX_OUT="$OUT" DF_SCANFIX_ANSWER="$OUT/scan-before.txt" DF_SCANFIX_PKG="$PKG" \
  DF_CONSOLE_PORT="$PAGE_PORT" DF_E2E_PEOPLE="$HT_OUT/test-people.json" DF_E2E_OUT="$LOGS/playwright" \
  npx playwright test -c playwright.lab.config.ts e2e/lab/scan-fix.spec.ts) 2>&1 | tee "$LOGS/browser-test.log"
[ "${PIPESTATUS[0]}" = 0 ] || fail "the browser test failed (see $LOGS/browser-test.log)."

say "5/6 Scan again and diff"
scan "$OUT/scan-after.txt" || fail "the second scan did not give a whole answer."
# What is gone ("<") and what is new (">"). The answer holds at most 200 rows (the document's cap), so when it was capped a row from the cut tail may
# come in for each row that went (at most; the tail can run out): it must sort after every row the first answer held, and rows shown plus "oss-capped" must fall by at least the rows that went.
python3 - "$OUT/scan-before.txt" "$OUT/scan-after.txt" "$PKG" > "$OUT/diff.txt" <<'PY' || fail "the two scans do not differ by the fix of $PKG alone (see $OUT/diff.txt)."
import re, sys
def read(path):
    rows, capped = set(), 0
    for line in open(path):
        w = line.split()
        if w[:1] == ["oss-finding"]: rows.add(tuple(w[1:]))
        if w[:1] == ["oss-capped"]: capped = int(w[1])
    return rows, capped
(before, cap_b), (after, cap_a), pkg = read(sys.argv[1]), read(sys.argv[2]), sys.argv[3]
# The same order as the scan command (servers.yaml): rating, then with a fix before without, then CVE and package.
rank = {"CRITICAL": 0, "HIGH": 1, "UNKNOWN": 1, "MEDIUM": 2, "LOW": 3}
key = lambda r: (rank.get(r[1], 1), r[4] == "-", r[0], r[2])
gone, new = sorted(before - after), sorted(after - before)
for r in gone: print("<", "oss-finding", *r)
for r in new: print(">", "oss-finding", *r)
bad = []
if not gone: bad.append("no row is gone")
# The fix of a group sends every package of its CVEs (one CVE can name openssl and openssl-libs): those packages may go too, no others.
group = {r[2] for r in before if r[0] in {x[0] for x in before if x[2] == pkg}}
if any(r[2] not in group for r in gone): bad.append("a row of a package outside the fixed group is gone")
# The cut tail can run out (fewer rows hidden than rows gone), and rows of the package can be hidden too: so no exact counts, but the totals
# (rows shown + rows capped) must fall by at least the rows that went, and at most one row per gone row may come in from the tail.
if len(new) > (min(len(gone), cap_b) if cap_b else 0): bad.append(f"{len(new)} rows are new, {len(gone)} are gone, capped before: {cap_b}")
if new and any(key(r) <= max(map(key, before)) for r in new): bad.append("a new row sorts inside the first answer")
if (len(before) + cap_b) - (len(after) + cap_a) < len(gone): bad.append(f"the total went from {len(before) + cap_b} to {len(after) + cap_a}, not down by {len(gone)}")
print(f"# gone {len(gone)} ({pkg}), new {len(new)} (from the cut tail), capped {cap_b} -> {cap_a}, unchanged {len(before & after)}")
if bad: print("# FAIL:", "; ".join(bad)); sys.exit(1)
PY
say "    $(tail -1 "$OUT/diff.txt")"

say "    The console reads both answers, light and dark (the lab console is still up)"
(cd "$ROOT/console/web" && DF_E2E_LAB=1 DF_SCANFIX=1 DF_SCANFIX_OUT="$OUT" DF_SCANFIX_ANSWER="$OUT/scan-before.txt" DF_SCANFIX_AFTER="$OUT/scan-after.txt" DF_SCANFIX_PKG="$PKG" \
  DF_CONSOLE_PORT="$PAGE_PORT" DF_E2E_PEOPLE="$HT_OUT/test-people.json" DF_E2E_OUT="$LOGS/playwright-rescan" \
  npx playwright test -c playwright.lab.config.ts e2e/lab/scan-fix.spec.ts) 2>&1 | tee "$LOGS/browser-rescan.log"
[ "${PIPESTATUS[0]}" = 0 ] || fail "the console did not show the fix in the re-scan (see $LOGS/browser-rescan.log)."

if [ -n "$KEEP" ]; then
  say "6/6 Teardown skipped (--keep)"
else
  say "6/6 Teardown"
  teardown || exit 1
fi
RESULT="PASS"; WHY=""
exit 0
