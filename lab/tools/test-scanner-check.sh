#!/bin/bash
# Issue #163: lab/tools/scanner-check.sh against a fake `aws`, with no AWS call. Part of ./ci.sh.
# It proves: a scanner that is on lets e2e go on; one that is explicitly off, or not subscribed (the free lab account), stops at once with exit code 3
# and words that name the gap; a state that cannot be read does not stop e2e (it waits as before); and e2e.sh calls the check before its wait.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CHECK="$HERE/scanner-check.sh"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin"
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
case "${DF_FAKE_SCANNER:-}" in
  subscription) echo "An error occurred (SubscriptionRequiredException) when calling the BatchGetAccountStatus operation: The AWS Access Key Id needs a subscription for the service" >&2; exit 254 ;;
  denied)       echo "An error occurred (AccessDeniedException) when calling the BatchGetAccountStatus operation: not allowed" >&2; exit 254 ;;
  *)            echo "${DF_FAKE_SCANNER}" ;;
esac
FAKE
chmod +x "$T/bin/aws"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
check() { env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_FAKE_SCANNER="$1" DF_SCANNER="${DF_TEST_SCANNER:-inspector}" bash "$CHECK" > "$T/out" 2>&1 && rc=0 || rc=$?; }

for st in ENABLED ENABLING; do
  check "$st"; [ "$rc" = 0 ] || fail "scanner $st stopped the run (exit $rc): $(cat "$T/out")"
done
ok "a scanner that is on or starting lets e2e go on (exit 0)"

for st in DISABLED SUSPENDED DISABLING SUSPENDING; do
  check "$st"; [ "$rc" = 3 ] || fail "scanner $st did not stop with exit 3 (exit $rc): $(cat "$T/out")"
  grep -q "scanner not available in this account: known gap, #157" "$T/out" || fail "the words do not name the gap: $(cat "$T/out")"
done
check subscription; [ "$rc" = 3 ] || fail "an unsubscribed account did not stop with exit 3 (exit $rc): $(cat "$T/out")"
grep -q "scanner not available in this account: known gap, #157" "$T/out" || fail "the words do not name the gap: $(cat "$T/out")"
ok "a scanner that is off, or not subscribed (the free lab account), stops at once: exit 3 and the words 'scanner not available in this account: known gap, #157'"

# Goal 29 (#167): when the scanner is not forced to Amazon Inspector, the same gap is no stop: exit 0 and the words name Trivy.
for st in DISABLED subscription; do
  DF_TEST_SCANNER=auto check "$st"; [ "$rc" = 0 ] || fail "with auto, the gap '$st' stopped the run (exit $rc): $(cat "$T/out")"
  grep -q "Trivy" "$T/out" || fail "the words do not name Trivy: $(cat "$T/out")"
done
ok "with the scanner on auto, an account with no Amazon Inspector goes on with Trivy (exit 0)"

# No account entry (the answer holds only a failedAccounts entry such as ACCESS_DENIED or INTERNAL_ERROR: the CLI prints None for the query), an empty
# answer, or a state we do not know is no proof of the gap: exit 0 with a note, and the wait goes on as before.
for st in None "" UNKNOWN_STATE; do
  check "$st"; [ "$rc" = 0 ] || fail "an unclear state '$st' stopped the run (exit $rc): $(cat "$T/out")"
  grep -q "not a clear answer" "$T/out" || fail "an unclear state '$st' was not named: $(cat "$T/out")"
done
ok "an empty, None or unknown state (a failedAccounts-only answer) does not claim the gap: exit 0 and a note"
check denied; [ "$rc" = 0 ] || fail "an unreadable state stopped the run (exit $rc): $(cat "$T/out")"
grep -q "could not be read" "$T/out" || fail "an unreadable state was not named: $(cat "$T/out")"
ok "a state that cannot be read does not stop e2e; it says so and waits as before"

# e2e.sh asks once, before its wait loop, and passes the exit code on.
E2E="$(dirname "$HERE")/e2e.sh"
# The first wait is found by its tag (step-3-wait in e2e.sh), not by its loop count: a later wait has loops of its own.
a="$(grep -n 'tools/scanner-check.sh' "$E2E" | head -1 | cut -d: -f1)"; b="$(grep -n 'step-3-wait' "$E2E" | head -1 | cut -d: -f1)"
[ "$(grep -c 'step-3-wait' "$E2E")" = 1 ] || fail "e2e.sh must have exactly one step-3-wait tag"
[ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ] || fail "e2e.sh does not run the scanner check before the step 3 wait"
grep -q 'exit "\$scanner_rc"' "$E2E" || fail "e2e.sh does not pass the exit code of the check on"
ok "e2e.sh runs the check once before its wait and exits with its code"
echo "scanner-check.sh with a fake aws: all checks passed"
