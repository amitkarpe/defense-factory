#!/bin/bash
# Defense Factory: lab 2 goes down every night (Issue #475). A launchd job runs `nightly-down.sh delete` at 23:00 SGT (lab/launchd/).
#
#   lab/nightly-down.sh            Report (the default): lists what lab 2 holds. Changes nothing.
#   lab/nightly-down.sh delete     Lists, saves each definition, deletes lab 2's hosts and the disks they held, reads lab 2 back.
#
# The reaper rules of aws-factory (decision 0006) for lab 2 only, in lab/tools/lab2-reaper.py: a host or a disk with BOTH tags
# project=defense-factory and Lab=lab2; a protect tag keeps an item; the definition is saved first; one failed delete does not stop
# the rest, and the run still exits 1. The rest of the account (existing images, servers, disks) is never listed or changed.
# The only way to AWS is the chief's route: `gh workflow run aws.yml -R amitkarpe/aws-factory --ref main -f run='<bash>'`. The bash is a
# fixed template: the reaper script (compressed), the account hash and one of two mode words. No text from outside goes into it.
# Which account: the delete runs in the account that aws.yml signs in to (OIDC). That must be lab 2's account, so the run is bound to it:
# the Mac keeps the sha256 of lab 2's account number in a private file (DF_NIGHTLY_ACCOUNT_SHA_FILE, default
# ~/.config/defense-factory/lab2-account.sha256, outside Git; make it with: printf %s <account number> | shasum -a 256), and the reaper
# stops before any read or delete unless STS shows an account with that hash. No file: this script stops before it asks the workflow.
# No profile, no SSO, no account number in this file.
# The log (~/.AGENTS-temp/defense-factory/lab/lab2/nightly-down-*.log) has every step, with account numbers and ARNs replaced
# (aws.yml prints the caller's ARN). A missed night is said loudly at the next delete run: "MISSED RUN".
# Exit 0 only when the workflow run succeeded, i.e. the delete and the read-back passed.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
mode="${1:-report}"
case "$mode" in report | delete) ;; *) echo "STOP: say report (the default) or delete." >&2; exit 2 ;; esac
REPO="${DF_NIGHTLY_AWS_REPO:-amitkarpe/aws-factory}"
LOG_DIR="${DF_NIGHTLY_LOG_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/lab2}"
ACCOUNT_SHA_FILE="${DF_NIGHTLY_ACCOUNT_SHA_FILE:-$HOME/.config/defense-factory/lab2-account.sha256}"
POLL="${DF_NIGHTLY_POLL:-15}"            # seconds between looks at the run
WAIT_MAX="${DF_NIGHTLY_WAIT_MAX:-2400}"  # give up after 40 minutes
MISSED_AFTER="${DF_NIGHTLY_MISSED_AFTER:-93600}"  # 26 hours without a good delete run
mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
STAMP="$LOG_DIR/last-good-delete"
LOG="$LOG_DIR/nightly-down-$mode-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S).log"

# No account number (12 digits) and no ARN reaches the log or the screen.
redact() { sed -E 's/[0-9]{12}/<account>/g; s#arn:aws[a-z-]*:[^ "'"'"',)]*#<arn>#g'; }
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*" | redact | tee -a "$LOG"; }
stop() { say "STOP: $*"; exit 1; }

command -v gh > /dev/null || stop "gh is not installed. Nothing was run."
account_sha="$(awk '{print tolower($1)}' "$ACCOUNT_SHA_FILE" 2> /dev/null | head -1)"
[[ "$account_sha" =~ ^[0-9a-f]{64}$ ]] || stop "no lab 2 account hash on file ($ACCOUNT_SHA_FILE, 64 hex characters: the sha256 of the account number). The delete would run in whatever account aws.yml signs in to. Nothing was run."

if [ "$mode" = delete ]; then
  if [ -f "$STAMP" ]; then
    age=$(( $(date +%s) - $(cat "$STAMP") ))
    [ "$age" -le "$MISSED_AFTER" ] || say "MISSED RUN: the last good nightly delete was $((age / 3600)) hours ago (more than $((MISSED_AFTER / 3600))). The Mac may have been asleep or off at 23:00 SGT. Running now."
  else
    say "No earlier good delete run is on record here: nothing to compare with."
  fi
fi

# The fixed template. The reaper is read from this repository; the token ties the run to this call.
token="lab2-$mode-$(date -u +%Y%m%dT%H%M%SZ)-$$"
payload="$(printf 'set -euo pipefail\necho %s\necho %s | base64 -d | gunzip > /tmp/lab2-reaper.py\nDF_LAB2_ACCOUNT_SHA256=%s python3 /tmp/lab2-reaper.py %s\n' \
  "$token" "$(gzip -9c "$HERE/tools/lab2-reaper.py" | base64 | tr -d '\n')" "$account_sha" "$mode")"
say "Lab 2 nightly $mode: start. Asking $REPO (aws.yml, main). Token $token."
out="$(gh workflow run aws.yml -R "$REPO" --ref main -f run="$payload" 2>&1)" || stop "gh could not start the workflow: $(echo "$out" | head -3)"
echo "$out" | redact >> "$LOG"
run_id="$(echo "$out" | sed -n 's#.*/actions/runs/\([0-9][0-9]*\).*#\1#p' | head -1)"
if [ -z "$run_id" ]; then   # an older gh does not print the run: take the newest dispatch since now, and check the token below
  sleep "$POLL"
  run_id="$(gh run list -R "$REPO" --workflow aws.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId' 2>/dev/null)"
fi
[ -n "$run_id" ] || stop "the workflow was asked but its run could not be found. Look at $REPO, aws.yml, by hand."
say "Workflow run $run_id: https://github.com/$REPO/actions/runs/$run_id"

waited=0; status=""
while [ "$waited" -lt "$WAIT_MAX" ]; do
  status="$(gh run view "$run_id" -R "$REPO" --json status,conclusion --jq '.status + " " + .conclusion' 2>/dev/null || echo "unreadable")"
  case "$status" in completed*) break ;; esac
  sleep "$POLL"; waited=$((waited + POLL))
done
case "$status" in completed*) ;; *) stop "the workflow run $run_id did not finish in $WAIT_MAX seconds (last look: ${status:-none}). Look at it by hand: nothing is assumed deleted." ;; esac
conclusion="${status#completed }"
say "Workflow run $run_id finished: $conclusion."

gh run view "$run_id" -R "$REPO" --log 2>&1 | redact > "$LOG.run"
grep -q "$token" "$LOG.run" || stop "run $run_id does not show this call's token: it may be another run. The log is $LOG.run. Nothing is assumed."
# What the reaper said: the JSON list, then the lines of the run.
sed -n '/^{/,/^}/p' "$LOG.run" | head -400 | cut -c1-220 | tee -a "$LOG"
if [ "$conclusion" != success ]; then
  say "Lab 2 nightly $mode: FAILED ($conclusion). A delete failed, or something of lab 2 is left. Details: $LOG.run"
  exit 1
fi
[ "$mode" = delete ] && date +%s > "$STAMP"
say "Lab 2 nightly $mode: done."
