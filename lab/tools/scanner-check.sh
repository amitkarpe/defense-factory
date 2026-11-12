#!/bin/bash
# One read-only check before e2e.sh waits for the scanner (Issue #163): is Amazon Inspector EC2 scanning on in this account?
# The free lab account cannot have it (known gap, #157, FUTURE item 39); waiting 30 minutes for it is a waste.
#   exit 0  the scanner is on (or starting), or its state could not be read (a note says so: the wait goes on as before)
#   exit 3  the scanner is not available in this account: stop at once (3 is for this case only)
set -uo pipefail
err_file="$(mktemp)"; trap '/bin/rm -f "$err_file"' EXIT
if status="$(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ec2.status' --output text 2>"$err_file")"; then
  case "$status" in
    ENABLED|ENABLING) echo "Scanner: Amazon Inspector EC2 scanning is $status."; exit 0 ;;
    *) echo "STOP: scanner not available in this account: known gap, #157. (Amazon Inspector EC2 scanning is '$status'.)" >&2; exit 3 ;;
  esac
fi
err="$(cat "$err_file")"
if [[ "$err" == *SubscriptionRequiredException* ]]; then
  echo "STOP: scanner not available in this account: known gap, #157. (Amazon Inspector is not subscribed here.)" >&2; exit 3
fi
echo "Scanner: the Inspector state could not be read ($(printf '%s' "$err" | head -1)); waiting for the scan as before."
exit 0
