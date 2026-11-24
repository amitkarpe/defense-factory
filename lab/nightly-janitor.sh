#!/bin/bash
# Defense Factory: the nightly janitor (Goal N, #577). Takes down the lab stacks of Amit's own accounts every night and reads each back.
#
#   lab/nightly-janitor.sh            Runs `lab/lab.sh down` for each account/lab pair below, then reads each back (status must say NONE).
#   lab/nightly-janitor.sh --show     Prints the pairs and changes nothing.
#
# A launchd job runs it at 23:30 (lab/launchd/nightly-janitor.plist, the Mac's own time zone: SGT while the Mac is set to Singapore time).
# `down` removes only stacks, images, snapshots, sample buckets and the like that this project made with its own tags. It never touches the base
# stack, the bridge role or the Cognito pool. The next day's demo stack is made the next morning (`lab/lab.sh up`), so a 23:30 run never meets it.
# Amit's demo account (profile amit): `down` whatever its age. The `lab` account is shared with other workers: only an expired stack goes there
# (`lab.sh janitor`, which leaves a stack whose TTL is not over). DF_JANITOR_PAIRS (profile:lab) and DF_JANITOR_EXPIRED_PROFILES change the lists. No account number is in this file: the account file of
# the amit pair is the one lab/lab.sh already uses (~/.config/defense-factory/lab-account-amit).
# Exit 0 only when every pair reads back NONE. The log is ~/.AGENTS-temp/defense-factory/janitor/<time>.log; a failed pair does not stop the rest.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PAIRS="${DF_JANITOR_PAIRS:-amit:amit}"          # profile:lab name, taken down whatever its age (Amit's own demo account)
EXPIRED_PROFILES="${DF_JANITOR_EXPIRED_PROFILES:-lab}"  # profiles where only expired stacks go (lab.sh janitor): other workers' labs stay
LOG_DIR="${DF_JANITOR_LOG_DIR:-$HOME/.AGENTS-temp/defense-factory/janitor}"
export AWS_PAGER=""
# launchd gives a short PATH: the AWS CLI is in ~/.local/bin on this Mac.
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

if [ "${1:-}" = "--show" ]; then
  for pair in $PAIRS; do echo "profile ${pair%%:*}, lab ${pair##*:}: lab/lab.sh down, then status"; done
  for profile in $EXPIRED_PROFILES; do echo "profile $profile: lab/lab.sh janitor (expired stacks only), then a count of 0 expired left"; done
  exit 0
fi

mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
LOG="$LOG_DIR/$(date -u +%Y%m%dT%H%M%SZ).log"
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }
say() { echo "$(sgt) SGT $*" | sed -E 's/[0-9]{12}/<account>/g' | tee -a "$LOG"; }

bad=0
for pair in $PAIRS; do
  profile="${pair%%:*}"; name="${pair##*:}"
  say "== profile $profile, lab $name: down"
  if [ "$profile" = "amit" ]; then
    export DF_LAB_PROFILE=amit DF_LAB_ACCOUNT_FILE="$HOME/.config/defense-factory/lab-account-amit" DF_LAB_VPC_NAME=amit-lab DF_LAB_SUBNET_NAME=public DF_LAB_INSTANCE_PROFILE=AmazonSSMRoleForInstancesQuickSetup
  else
    unset DF_LAB_PROFILE DF_LAB_ACCOUNT_FILE DF_LAB_VPC_NAME DF_LAB_SUBNET_NAME DF_LAB_INSTANCE_PROFILE
  fi
  export DF_LAB_NAME="$name"
  "$HERE/lab.sh" down 2>&1 | sed -E 's/[0-9]{12}/<account>/g' >> "$LOG"
  down_rc="${PIPESTATUS[0]}"
  [ "$down_rc" = 0 ] || { say "   down exited $down_rc (a leftover image, snapshot or bucket may remain): see $LOG"; bad=1; }
  after="$("$HERE/lab.sh" status 2>&1 | sed -E 's/[0-9]{12}/<account>/g')"
  echo "$after" >> "$LOG"
  # Only the exact line `Stack <name>: NONE` counts (status prints it when CloudFormation says the stack does not exist).
  if echo "$after" | grep -qE '^Stack [A-Za-z0-9-]+: NONE$'; then say "   read back: NONE"; else say "   NOT NONE: look at $LOG"; bad=1; fi
done
# Other workers' labs: only a stack whose TTL is over goes (lab.sh janitor); a running one is never touched.
for profile in $EXPIRED_PROFILES; do
  say "== profile $profile: janitor (expired stacks only)"
  unset DF_LAB_ACCOUNT_FILE DF_LAB_VPC_NAME DF_LAB_SUBNET_NAME DF_LAB_INSTANCE_PROFILE
  export DF_LAB_PROFILE="$profile" DF_LAB_NAME=main
  out="$("$HERE/lab.sh" janitor 2>&1 | sed -E 's/[0-9]{12}/<account>/g')"; rc="${PIPESTATUS[0]}"
  echo "$out" >> "$LOG"
  if [ "$rc" = 0 ] && echo "$out" | grep -qE 'Expired lab stacks left: 0\.'; then say "   read back: no expired stack left"; else say "   NOT clean (exit $rc): look at $LOG"; bad=1; fi
done
say "done, exit $bad"
exit "$bad"
