#!/bin/bash
# lab/two-accounts.sh and the --keep / --teardown options of lab/scan-fix.sh (Goal D M4, #172), part of ./ci.sh. A fake `aws`, no real AWS, no browser.
# It proves: the plan starts nothing and makes no AWS call; a missing account file, a missing baseline and two profiles that are one account each STOP before
# anything runs (and print no account number); --teardown needs the kept.txt of a --keep run, of the same lab, and deletes nothing when that run made no stack.
# The real run is the manager's.
set -euo pipefail
unset BASH_ENV ENV   # a shell start file can put the real aws back first in PATH
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
mkdir -p "$T/bin" "$T/home/.config/defense-factory"
ACCT="$(printf '%s%s' 99998 8887777)"   # made up, built here: no 12-digit number is written in a file
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
case "$*" in "sts get-caller-identity"*) echo "${FAKE_ACCT_BY_PROFILE_PREFIX:-}$DF_FAKE_ACCT" ;; *) echo None ;; esac
FAKE
chmod +x "$T/bin/aws"; : > "$T/calls.log"
export DF_FAKE="$T" DF_FAKE_ACCT="$ACCT" PATH="$T/bin:$PATH"
printf 'snap-0aaaaaaaaaaaaaaaa snap-0bbbbbbbbbbbbbbbb\n' > "$T/baseline.md"
export DF_AMIT_BASELINE="$T/baseline.md"

out="$(HOME="$T/home" "$LAB_DIR/two-accounts.sh" --pkg curl-minimal)" || fail "the plan did not exit 0"
grep -q 'nothing was started' <<< "$out" || fail "the plan does not say nothing was started"
[ ! -s "$T/calls.log" ] || fail "the plan made an AWS call: $(cat "$T/calls.log")"
ok "the plan starts nothing and makes no AWS call"

res="$(HOME="$T/home" "$LAB_DIR/two-accounts.sh" --pkg curl-minimal --run 2>&1)" && fail "a run with no amit account file went on"
grep -q 'no account file for amit' <<< "$res" || fail "no STOP for the missing account file: $res"
[ ! -s "$T/calls.log" ] || fail "an AWS call before the account file was checked"
ok "a missing account file for amit STOPs before any AWS call"

printf '%s\n' "$ACCT" > "$T/home/.config/defense-factory/amit-account"
res="$(HOME="$T/home" "$LAB_DIR/two-accounts.sh" --pkg curl-minimal --run 2>&1)" && fail "two profiles of one account went on"
grep -q 'profile amit is the lab account' <<< "$res" || fail "no STOP for one account twice: $res"
grep -q "$ACCT" <<< "$res" && fail "the STOP printed an account number"
grep -q 'cloudformation\|ec2\|ssm' "$T/calls.log" && fail "a lab call was made: $(cat "$T/calls.log")"
ok "profile amit equal to the lab account STOPs, prints no number, and runs nothing"

res="$(HOME="$T/home" DF_AMIT_BASELINE="$T/none.md" "$LAB_DIR/two-accounts.sh" --pkg curl-minimal --run 2>&1)" && fail "a run with no baseline went on"
grep -q 'no baseline' <<< "$res" || fail "no STOP for the missing baseline: $res"
ok "a missing baseline STOPs"

# scan-fix.sh: the new options.
S="$LAB_DIR/scan-fix.sh"
res="$("$S" --lab main --pkg curl-minimal --keep)"; grep -q 'Nothing was started' <<< "$res" || fail "--keep without --run started something"
"$S" --lab main --teardown --out "$T/none" >/dev/null 2>&1 && fail "--teardown without kept.txt went on"
mkdir "$T/kept"; printf 'lab=amit\nstack=x\nown=1\nhand_trial_pid=\n' > "$T/kept/kept.txt"
"$S" --lab main --teardown --out "$T/kept" >/dev/null 2>&1 && fail "--teardown took the kept.txt of another lab"
"$S" --lab main --teardown --run --out "$T/kept" >/dev/null 2>&1 && fail "--teardown with --run went on"
printf 'lab=main\nstack=x\nown=0\nhand_trial_pid=1\n' > "$T/kept/kept.txt"
: > "$T/calls.log"
"$S" --lab main --teardown --out "$T/kept" >/dev/null 2>&1 || fail "--teardown of a kept run that made no stack failed"
grep -q 'cloudformation delete\|lab.sh down' "$T/calls.log" && fail "--teardown deleted a stack this run did not make"
grep -q '^Result: PASS' "$T/kept/STEPS-teardown.txt" || fail "no PASS in STEPS-teardown.txt"
[ -z "$(ps -p 1 -o command= | grep hand-trial.sh || true)" ] || fail "pid 1 is a hand-trial.sh?"
ok "scan-fix --keep needs --run; --teardown needs its own kept.txt, stops no other process, and deletes nothing it did not make"

# kill-started.sh: stops the pids a missed-deadline hand-trial.sh log names, only while they are its kind of process, and nothing else.
K="$LAB_DIR/tools/kill-started.sh"
node -e 'setTimeout(() => {}, 60000)' & NODE_PID=$!
sleep 60 & OTHER_PID=$!
sleep 1
printf 'The console is left running (page 4470, logs in x). Stop it with: kill %s %s 999999 not-a-pid\n' "$NODE_PID" "$OTHER_PID" > "$T/ht.log"
"$K" "$T/none.log"; printf 'ready: 2 servers online\n' > "$T/ok.log"; "$K" "$T/ok.log"
kill -0 "$NODE_PID" 2>/dev/null || fail "kill-started killed a node process for a healthy log"
"$K" "$T/ht.log"
sleep 1
if kill -0 "$NODE_PID" 2>/dev/null; then kill "$NODE_PID" "$OTHER_PID" 2>/dev/null || true; fail "kill-started left a node child of the log running"; fi
kill -0 "$OTHER_PID" 2>/dev/null || fail "kill-started killed a process that is not a console child"
kill "$OTHER_PID" 2>/dev/null || true
ok "kill-started stops the child pids a log names (only node/npx/vite/hand-trial), ignores other pids, a missing log and a healthy log"

# A describe-stacks error that is not "does not exist" is UNKNOWN, never NONE (scan-fix stack()).
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
case "$*" in
  "cloudformation describe-stacks"*) if [ "${FAKE_DS:-}" = missing ]; then echo "An error occurred (ValidationError) when calling the DescribeStacks operation: Stack with id x does not exist" >&2; else echo "An error occurred (AccessDenied) when calling the DescribeStacks operation: denied" >&2; fi; exit 254 ;;
  *) echo None ;;
esac
FAKE
STACKFN="$(sed -n '/^stack() {/,/^}/p' "$LAB_DIR/scan-fix.sh")"
[ "$(STACK=x FAKE_DS=missing bash -c "$STACKFN; stack")" = NONE ] || fail "a missing stack is not NONE"
[ "$(STACK=x FAKE_DS=denied bash -c "$STACKFN; stack")" = UNKNOWN ] || fail "an AccessDenied is not UNKNOWN"
ok "scan-fix stack(): only a missing stack is NONE, any other error is UNKNOWN"
