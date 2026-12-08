#!/bin/bash
# Goal 41 M4 slice 4.1 (#271, #324): lab/e2e.sh runs on the console only, from start to end.
#
# Two things are proved here, with no AWS call and no browser:
#   1. One mode. The script starts no old page (no VITE_DF_MODE, no DF_OLD_PAGE, no `vite --host`), names no old spec
#      (app/e2e/), and has no "not on the console yet" skip: a console spec that is not there stops the run.
#   2. A dry start (the "second reader" of docs/foundation/LEARNINGS.md). The script is copied next to a fake aws, a fake
#      lab.sh, a fake bridge (curl answers as the bridge and the page do) and a fake browser test, then run from start to
#      end with every step switched on. It must reach "Done." and call every step's console spec, in the loop's order.
#      The fakes are proven: the fake aws writes its calls to a log, and the fake playwright writes the spec of every step.
#
# Part of ./ci.sh, no AWS call, no lab, no port.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
REPO="$(dirname "$LAB_DIR")"
WEB="$REPO/console/web"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# The script under test, its lab names and its test people, next to the console specs it names.
mkdir -p "$T/lab/tools" "$T/lab/scenarios" "$T/app/src/core" "$T/bin" "$T/console/web"
cp "$LAB_DIR/e2e.sh" "$T/lab/e2e.sh"; cp "$LAB_DIR/labs.json" "$T/lab/labs.json"
cp "$HERE/lab-name.ts" "$T/lab/tools/lab-name.ts"; cp "$REPO/app/src/core/labname.ts" "$T/app/src/core/labname.ts"
cp "$HERE/test-people.ts" "$T/lab/tools/test-people.ts"
cp "$HERE/ai-path-snapshot.sh" "$HERE/aws-audit.sh" "$T/lab/tools/"   # step 4p counts the bridge's AWS calls with these (the real ones)
printf '#!/bin/bash\nexit 0\n' > "$T/lab/tools/alas-refresh.sh"; chmod +x "$T/lab/tools/alas-refresh.sh"   # step 6k reads the Amazon feed; nothing is downloaded here
cp "$LAB_DIR/scenarios/forwarded-notice.eml" "$T/lab/scenarios/"
cp -R "$WEB/e2e" "$T/console/web/e2e"

# The fakes. `aws` answers what the script reads back and counts what it is asked, so a "before" and an "after" differ
# where the loop proves a change, and match where it proves none. Nothing here reaches a network or an AWS account.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/aws.log"
# A counter per read: the first call is the state before a fix, the second the state after it.
n() { local f="$DF_FAKE/n-$1" c=0; [ -f "$f" ] && c="$(cat "$f")"; echo $((c + 1)) > "$f"; echo "$((c + 1))"; }
# The server of a call that names one server of this stack (Key=tag:Name,Values=<stack>-a).
letter() { printf '%s' "$1" | sed -nE 's/.*Values=[^ ]*-([a-f])( |$).*/\1/p' | head -1; }
case "$*" in
  *"cloudformation describe-stacks"*) exit 255 ;;
  *"ssm send-command"*) printf '%s' "$*" > "$DF_FAKE/last.txt"; echo "cmd-1" ;;
  *"ec2 describe-snapshots"*) echo "0" ;;                       # no snapshot from before a fix is left
  *"ssm list-commands"*) echo "0" ;;                            # server b got no update command
  *"ec2 describe-instances"*) case "$*" in *"length("*|*"--query length"*) echo "0" ;; *) echo "i-0123456789abcdef0" ;; esac ;;
  *"list-command-invocations"*) p="$(cat "$DF_FAKE/last.txt")"
    case "$p" in
      # The versions on both servers: the same before and after the roll-back of the failure path.
      *"rpm -q sudo openssl curl-minimal kernel"*)
        printf 'srv-a\tSuccess\tsudo-1.9.5p2\nopenssl-3.0.8\ncurl-minimal-8.0.1\nkernel-6.1.100\nrunning 6.1.100\n'
        printf 'srv-b\tSuccess\tsudo-1.9.5p2\nopenssl-3.0.8\ncurl-minimal-8.0.1\nkernel-6.1.100\nrunning 6.1.100\n' ;;
      *"rpm -q rsync"*) c="$(n rsync)"; [ "$c" -le 2 ] && v=3.2.3 || v=3.2.7; printf 'rsync-%s\nrsync-%s\n' "$v" "$v" ;;
      *"rpm -q vim-minimal bind-utils"*) c="$(n vim)"; [ "$c" = 1 ] && v=9.0.1 || v=9.0.2
        printf 'bind-utils-9.18.1\nvim-minimal-%s\nbind-utils-9.18.1\nvim-minimal-%s\n' "$v" "$v" ;;
      *"rpm -q jq"*) c="$(n jq)"; [ "$c" = 1 ] && v=1.6 || v=1.7; printf 'jq-%s\njq-%s\n' "$v" "$v" ;;
      # The four-server loop: bind changes everywhere; wget changes on a and c, and stays on b (its snapshot) and d.
      *"bind-utils wget"*) s="$(letter "$p")"; c="$(n "loop-$s")"
        [ "$c" = 1 ] && b=1.0 || b=1.5
        case "$s" in a|c) [ "$c" = 1 ] && w=1.0 || w=1.5 ;; *) w=1.0 ;; esac
        printf 'bind-utils-%s wget-%s running-kernel 6.1.100\n' "$b" "$w" ;;
      # The six-server fleet: gawk changes on all six; the kernel changes on the two that ran an older one.
      *"rpm -q gawk"*) c="$(n fleet)"
        for s in a b c d e f; do
          if [ "$c" = 1 ]; then g=5.1.0; case "$s" in a|b) k=6.1.100 ;; *) k=6.1.190-237.431.amzn2023 ;; esac
          else g=5.1.5; k=6.1.190-237.431.amzn2023; fi
          printf 'srv-%s\tgawk-%s running-kernel %s\n' "$s" "$g" "$k"
        done ;;
      *) printf 'ok\n' ;;
    esac ;;
  *) exit 255 ;;
esac
FAKE
# The bridge and the page, as the script reads them: the health line that says TEST, two servers (more when the loop asks
# lab.sh for more), and a proof whose scanner agreed.
cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
echo "curl $*" >> "$DF_FAKE/curl.log"
for a in "$@"; do
  case "$a" in
    */api/health*) [ -f "$DF_FAKE/page-up" ] || exit 7; echo '{"approval":"TEST"}'; exit 0 ;;
    */api/servers*) count=2; [ -f "$DF_FAKE/servers" ] && count="$(cat "$DF_FAKE/servers")"
      printf '{"servers":['; i=0
      for s in a b c d e f; do [ "$i" -lt "$count" ] || break; [ "$i" = 0 ] || printf ','; printf '{"name":"srv-%s","online":true,"scanned":true,"findings":500}' "$s"; i=$((i + 1)); done
      printf ']}\n'; exit 0 ;;
    # A write with no person is refused (step 4p): the fake answers 403 and writes the body to the -o file.
    */api/runs*) o=""; p=""; for b in "$@"; do [ "$p" = -o ] && o="$b"; p="$b"; done; [ -n "$o" ] && echo '{"error":"Sign in first"}' > "$o"; echo 403; exit 0 ;;
    */api/ledger*) echo '{"entries":[{"kind":"approved","proof":{"scanner":{"state":"agreed","seconds":12}}}]}'; exit 0 ;;
  esac
done
exit 0
FAKE
# The browser test: it logs the spec of every step (that is the loop's order, checked below) and does what a step's own
# spec leaves in the evidence folder: the pairs' summary, and the mail the ways step reads and moves to its folder.
cat > "$T/bin/npx" <<'FAKE'
#!/bin/bash
echo "npx $*" >> "$DF_FAKE/npx.log"
[ "${1:-}" = "vite" ] && touch "$DF_FAKE/page-up"   # the console page is up from here
if [ -n "${DF_E2E_SHOTS:-}" ]; then
  : >> "$DF_E2E_SHOTS/bridge.log"
  # Reading notices writes nothing: the log is not made here (step 4p takes its hash before and after).
  # The notices test also asks the AI to explain one row (Goal F, M4): the real bridge records that as ONE line of kind "explained".
  # (A real lab's log exists before the notices step: sign-in and the earlier steps write to it. The fake makes it empty first.)
  [ -e "$DF_E2E_SHOTS/ledger.jsonl" ] || : > "$DF_E2E_SHOTS/ledger.jsonl"
  case "$*" in *notices.spec.ts*) echo '{"kind":"explained","who":"Ben Tan","what":"agency-notice.pdf"}' >> "$DF_E2E_SHOTS/ledger.jsonl" ;; *) : >> "$DF_E2E_SHOTS/ledger.jsonl" ;; esac
  # The patching test asks the AI to explain a server row and a missing-patch row (Goal F, M6): TWO lines of kind "explained", and the window it saved for step 6t.
  case "$*" in *patching.spec.ts*) printf '%s\n%s\n' '{"kind":"explained","who":"Ben Tan","what":"server a"}' '{"kind":"explained","who":"Ben Tan","what":"curl-minimal"}' >> "$DF_E2E_SHOTS/ledger.jsonl"; echo "2026-01-01T00:00:00Z 2026-01-01T00:01:00Z" > "$DF_E2E_SHOTS/ai-window-patching.txt" ;; esac
  case "${DF_E2E_WAYS:-}" in folder) mkdir -p "$DF_E2E_SHOTS/inbox/read"; mv "$DF_E2E_SHOTS/inbox/"*.eml "$DF_E2E_SHOTS/inbox/read/" 2>/dev/null || true ;; esac
  case "$*" in *pairs.spec.ts*) echo '{"summary":{"repeatsRecognised":7,"lookAlikesKeptApart":3}}' > "$DF_E2E_SHOTS/pairs-result.json" ;; esac
fi
exit 0
FAKE
printf '#!/bin/bash\nexit 0\n' > "$T/bin/sleep"   # the waits between read-backs
printf '#!/bin/bash\nexit 0\n' > "$T/bin/docker"  # the containers step counts what is left
# The lab, its role, the scanner check and the read-back tools of the routine steps: this dry start proves the shape of
# the loop, not an AWS answer (a real-lab run is the architect's).
cat > "$T/lab/lab.sh" <<'FAKE'
#!/bin/bash
echo "lab.sh $*" >> "$DF_FAKE/lab.log"
command -v aws >> "$DF_FAKE/which-aws.log"   # the aws that the script's own bash finds (BASH_ENV can reset PATH)
case "$1" in
  up) echo "Creating $DF_LAB_STACK. Waiting until it is ready..."; echo 2 > "$DF_FAKE/servers" ;;
  servers) echo "$2" > "$DF_FAKE/servers" ;;
  down) echo 0 > "$DF_FAKE/servers" ;;
  images) echo "(no images)" ;;
esac
exit 0
FAKE
printf '#!/bin/bash\nexit 0\n' > "$T/lab/bridge-role.sh"
printf '#!/bin/bash\necho "the scanner is there (Trivy, on each server)"\nexit 0\n' > "$T/lab/tools/scanner-check.sh"
printf '#!/bin/bash\n[ -z "${1:-}" ] || echo fake-reader-role > "$1"\necho "    reader role fake: 12 of 12 write actions denied"\nexit 0\n' > "$T/lab/tools/reader-role-denies.sh"   # the real one asks IAM
for t in patch-readback rules-readback s3-readback containers-readback functions-readback costs-readback image-readback trail-readback ai-writes-readback move-memory teardown-readback; do
  printf '#!/usr/bin/env python3\nprint("fake %s: ok")\n' "$t" > "$T/lab/tools/$t.py"
done
# Issue #417: the run asks the gate before any AWS call. This dry loop is not a stuck goal, so the fake says OK.
cat > "$T/gate.sh" <<'FAKE'
#!/bin/bash
echo "OK: no stuck pattern for goal ${2:-}"
exit 0
FAKE
chmod +x "$T/bin/"* "$T/lab/lab.sh" "$T/lab/bridge-role.sh" "$T/lab/tools/scanner-check.sh" "$T/lab/tools/reader-role-denies.sh" "$T/gate.sh"

# One run of the whole loop. No DF_E2E_SKIP_* is set: every step is switched on, so a step that the script drops would
# show as a missing spec below. BASH_ENV is cleared, so PATH is the one with the fakes in it (LEARNINGS.md: a dry run
# that calls the real aws is a real run). The gate is the fake above: the real gate is not on this machine.
run() { : > "$T/aws.log"; : > "$T/which-aws.log"; : > "$T/npx.log"; /bin/rm -f "$T/page-up" "$T/servers" "$T/last.txt" "$T"/n-*
  env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_GATE="$T/gate.sh" DF_LAB_NAME=fixer DF_LAB_EVIDENCE_DIR="$T/out" \
    bash "$T/lab/e2e.sh" > "$T/run.out" 2>&1 && rc=0 || rc=$?; }

run
[ "$rc" = 0 ] || fail "the whole loop did not finish on the console (exit $rc): tail of $T/run.out: $(tail -5 "$T/run.out")"
grep -q "^.*Done\. Scanner:" "$T/run.out" || fail "the run did not reach its Done line: $(tail -5 "$T/run.out")"
ok "the whole loop ran from start to end with every step on, and reached its Done line"

# The fakes were the ones the script ran, and the console was the thing that started.
grep -q "describe-stacks" "$T/aws.log" || fail "the fake aws was never called: the run did not read the stack"
# Which aws the script's own bash found: the fake lab.sh, called from inside e2e.sh, wrote it. A real aws here is a real run.
[ -s "$T/which-aws.log" ] || fail "the fake lab.sh never said which aws it found: the proof is missing"
[ "$(sort -u "$T/which-aws.log")" = "$T/bin/aws" ] || fail "the script's own bash found another aws than the fake: $(sort -u "$T/which-aws.log")"
grep -qx "npx vite" "$T/npx.log" || fail "the console's page did not start: $(cat "$T/npx.log")"
grep -q "vite --host" "$T/npx.log" && fail "the old page was started: $(cat "$T/npx.log")"
ok "the console page started, the old page was never started, and the aws the script found is the fake"

# Every step, in the loop's order: the console spec each step ran, as playwright was called.
expected="people notices outcomes intake failure critical-decline critical restart fix memory pairs memory-tools scanner earned loop loop loop fleet ways ways rules s3 containers-lab functions-lab costs patching images images trail"
actual="$(grep "^npx playwright test" "$T/npx.log" | grep "e2e/lab/" | sed -E 's#.*e2e/lab/([a-z0-9-]+)\.spec\.ts#\1#' | tr '\n' ' ' | sed 's/ $//')"
[ "$actual" = "$expected" ] || fail "the steps did not run in the loop's order.
  expected: $expected
  actual:   $actual"
ok "every step ran, in order ($(echo "$expected" | wc -w | tr -d ' ') browser tests), and each one is a console spec"

# A spec the default run never calls is still on the skip list (Issue #416). The real script passes.
# A fixture of the same script that skips notices, even with no switch set, must stop and name that spec.
bash "$HERE/check-skipped-steps.sh" "$T/npx.log" "$WEB/e2e/lab" \
  || fail "the real lab run still skips a step that has a console spec"
ok "the default run calls every console spec, apart from the named opt-in steps"
cp "$T/lab/e2e.sh" "$T/lab/e2e.real.sh"
awk 'NR==1{print; print "export DF_E2E_SKIP_NOTICES=1"; next} {print}' "$T/lab/e2e.real.sh" > "$T/lab/e2e.sh"
run
[ "$rc" = 0 ] || fail "the fixture run did not finish (exit $rc): $(tail -3 "$T/run.out")"
skip_out="$(bash "$HERE/check-skipped-steps.sh" "$T/npx.log" "$WEB/e2e/lab" 2>&1)" && fail "a skipped notices step was accepted"
printf '%s\n' "$skip_out" | grep -qx "STOP: step notices has a console spec (e2e/lab/notices.spec.ts) and is still on the skip list" \
  || fail "the skip was not named: $skip_out"
cp "$T/lab/e2e.real.sh" "$T/lab/e2e.sh"
ok "a step left on the skip list, with its spec still there, stops the check"

# No step was waved through.
grep -q "not on the console yet: " "$T/run.out" && fail "the run still skips a step: $(grep "not on the console yet: " "$T/run.out")"
ok "no step was skipped with a 'not on the console yet' line"

# DF_E2E_FROM starts at a named step: the setup still runs, from pairs on the main fix, the memory step and the trail step are skipped too (kept servers have nothing left to fix; the trail needs this run's own rsync line), every step before it is skipped, and a name that is
# not a step stops the run with one line (a fix at step 6r costs 6r to the end, not the whole loop).
DF_E2E_FROM=s3 run
[ "$rc" = 0 ] || fail "a run from s3 did not finish (exit $rc): $(tail -5 "$T/run.out")"
from="$(grep "^npx playwright test" "$T/npx.log" | grep "e2e/lab/" | sed -E 's#.*e2e/lab/([a-z0-9-]+)\.spec\.ts#\1#' | tr '\n' ' ' | sed 's/ $//')"
[ "$from" = "people s3 containers-lab functions-lab costs patching images images" ] || fail "DF_E2E_FROM=s3 ran the wrong steps: $from"
DF_E2E_FROM=nope run
[ "$rc" = 1 ] && grep -q "STOP: DF_E2E_FROM=nope is not a step" "$T/run.out" || fail "a wrong DF_E2E_FROM did not stop the run: $(tail -3 "$T/run.out")"
ok "DF_E2E_FROM=s3 skips every step before s3 and keeps the setup but not the main fix or the trail step; a wrong name stops the run"

# The one mode: the old page's start, its specs and its skip are gone from the script itself.
grep -qE "app/e2e/|DF_OLD_PAGE|VITE_DF_MODE|--console-spec" "$LAB_DIR/e2e.sh" && fail "lab/e2e.sh still names the old page: $(grep -nE "app/e2e/|DF_OLD_PAGE|VITE_DF_MODE|--console-spec" "$LAB_DIR/e2e.sh")"
grep -qE '^CONSOLE=' "$LAB_DIR/e2e.sh" && fail "lab/e2e.sh still has a console switch"
ok "lab/e2e.sh names no old page, no old spec and no console switch"

# A console spec that is not there is an error, not a skip. Preflight (Issue #417) checks it before step 1, so the run
# stops before any AWS call and before the browser step, and says why.
/bin/rm "$T/console/web/e2e/lab/people.spec.ts"
run
[ "$rc" = 1 ] || fail "a missing console spec did not stop the run (exit $rc): $(tail -3 "$T/run.out")"
grep -q "STOP: the console spec e2e/lab/people.spec.ts is not there" "$T/run.out" \
  || fail "a missing console spec did not say why it stopped: $(tail -3 "$T/run.out")"
grep -q "describe-stacks" "$T/aws.log" && fail "a missing spec reached AWS: $(cat "$T/aws.log")"
grep -q "^.*2c " "$T/run.out" && fail "a missing spec reached the browser step: $(tail -3 "$T/run.out")"
ok "a console spec that is not there stops the run at once, with one line, before any AWS call (not a skip)"

echo "lab/e2e.sh on the console only, with a fake aws, lab.sh and browser test: all checks passed"
