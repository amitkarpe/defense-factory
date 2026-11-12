#!/bin/bash
# Issue #165: lab/tools/trail-readback.py retries a throttled CloudTrail lookup, against a fake command, with no AWS call. Part of ./ci.sh.
# It proves: a throttled lookup that then works gives the count (exit 0); one that stays throttled gives up after 3 tries (exit 2); another error is not retried;
# a count of 0 is exit 1 as before.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
EVENT='{"Events":[{"CloudTrailEvent":"{\"userIdentity\":{\"arn\":\"arn:aws:sts::000000000000:assumed-role/defense-factory-bridge/s1\"},\"requestParameters\":{\"documentName\":\"doc\"}}"}]}'
cat > "$T/fake" <<'FAKE'
#!/bin/bash
echo "call" >> "$DF_FAKE/calls.log"
n=$(wc -l < "$DF_FAKE/calls.log" | tr -d ' ')
case "$DF_FAKE_MODE" in
  twice)  if [ "$n" -le 2 ]; then echo "An error occurred (ThrottlingException) when calling the LookupEvents operation: Rate exceeded" >&2; exit 254; fi; echo "$DF_FAKE_ANSWER" ;;
  always) echo "An error occurred (ThrottlingException) when calling the LookupEvents operation: Rate exceeded" >&2; exit 254 ;;
  denied) echo "An error occurred (AccessDeniedException) when calling the LookupEvents operation: not allowed" >&2; exit 254 ;;
  empty)  echo '{"Events":[]}' ;;
esac
FAKE
chmod +x "$T/fake"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
run() { : > "$T/calls.log"; DF_AWS_COMMAND="$T/fake" DF_TRAIL_WAIT=0 DF_FAKE="$T" DF_FAKE_MODE="$1" DF_FAKE_ANSWER="$EVENT" python3 -I "$HERE/trail-readback.py" s1 2026-01-01T00:00:00Z SendCommand doc > "$T/out" 2>&1 && rc=0 || rc=$?; calls=$(wc -l < "$T/calls.log" | tr -d ' '); }

run twice; [ "$rc" = 0 ] && [ "$calls" = 3 ] || fail "two refusals then an answer: exit $rc after $calls calls: $(cat "$T/out")"
grep -q "1 SendCommand calls; with doc: 1" "$T/out" || fail "no count after the retries: $(cat "$T/out")"
ok "a lookup that is throttled twice and then works gives its count (3 calls, exit 0)"

run always; [ "$rc" = 2 ] && [ "$calls" = 3 ] || fail "a lookup that stays throttled: exit $rc after $calls calls (want exit 2 after 3): $(cat "$T/out")"
grep -q "ThrottlingException" "$T/out" || fail "AWS's own words are not shown: $(cat "$T/out")"
ok "a lookup that stays throttled gives up after 3 tries and shows AWS's words (exit 2)"

run denied; [ "$rc" = 2 ] && [ "$calls" = 1 ] || fail "another error was retried or hidden: exit $rc after $calls calls: $(cat "$T/out")"
ok "an error that is not a throttle is not retried (1 call, exit 2)"

run empty; [ "$rc" = 1 ] && [ "$calls" = 1 ] || fail "no event must be exit 1 after 1 call: exit $rc after $calls calls: $(cat "$T/out")"
ok "no event found is exit 1, as before"
