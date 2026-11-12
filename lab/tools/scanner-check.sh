#!/bin/bash
# One read-only check before e2e.sh waits for the scanner (Issue #163): is Amazon Inspector EC2 scanning on in this account?
# The free lab account cannot have it (known gap, #157, FUTURE item 39); waiting 30 minutes for it is a waste.
#   exit 0  the scanner is on (or starting), or its state could not be read (a note says so: the wait goes on as before)
#   exit 3  Amazon Inspector is not available in this account and DF_SCANNER=inspector asks for it: stop at once. Only for proof: an explicit off state
#           (DISABLED, DISABLING, SUSPENDED, SUSPENDING) or SubscriptionRequiredException. An empty or unknown state, or a failed account entry, is "could not be read": exit 0.
#   Goal 29 (#167): without DF_SCANNER=inspector, an account with no Amazon Inspector is no stop. The bridge then scans the servers with Trivy (open source): exit 0.
set -uo pipefail
gap() { # $1: how the gap showed
  if [ "${DF_SCANNER:-auto}" = "inspector" ]; then echo "STOP: scanner not available in this account: known gap, #157. ($1)" >&2; exit 3; fi
  echo "Scanner: Amazon Inspector is not available in this account (known gap, #157). The open-source scanner, Trivy, is used (Goal 29). ($1)"; exit 0
}
err_file="$(mktemp)"; trap '/bin/rm -f "$err_file"' EXIT
if status="$(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ec2.status' --output text 2>"$err_file")"; then
  case "$status" in
    ENABLED|ENABLING) echo "Scanner: Amazon Inspector EC2 scanning is $status."; exit 0 ;;
    DISABLED|DISABLING|SUSPENDED|SUSPENDING) gap "Amazon Inspector EC2 scanning is '$status'." ;;
    # No account entry (the answer holds only failedAccounts, e.g. ACCESS_DENIED), or a state we do not know: no proof of the gap.
    *) echo "Scanner: the Inspector state is '${status:-empty}', not a clear answer; waiting for the scan as before."; exit 0 ;;
  esac
fi
err="$(cat "$err_file")"
if [[ "$err" == *SubscriptionRequiredException* ]]; then
  gap "Amazon Inspector is not subscribed here."
fi
echo "Scanner: the Inspector state could not be read ($(printf '%s' "$err" | head -1)); waiting for the scan as before."
exit 0
