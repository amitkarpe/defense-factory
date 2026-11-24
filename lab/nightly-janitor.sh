#!/bin/bash
# Defense Factory: the nightly janitor (Goal N, #577). Takes down the lab stacks of Amit's own accounts every night and reads each back.
#
#   lab/nightly-janitor.sh            Runs `lab/lab.sh down` for each account/lab pair below, then reads each back (status must say NONE).
#   lab/nightly-janitor.sh --show     Prints the pairs and changes nothing.
#
# A launchd job runs it at 23:30 (lab/launchd/nightly-janitor.plist, the Mac's own time zone: SGT while the Mac is set to Singapore time).
# `down` removes only stacks, images, snapshots, sample buckets and the like that this project made with its own tags. It never touches the base
# stack, the bridge role or the Cognito pool. The next day's demo stack is made the next morning (`lab/lab.sh up`), so a 23:30 run never meets it.
# Pairs: DF_JANITOR_PAIRS, default "amit:amit lab:main lab:worker1" (profile:lab name). No account number is in this file: the account file of
# the amit pair is the one lab/lab.sh already uses (~/.config/defense-factory/lab-account-amit).
# Exit 0 only when every pair reads back NONE. The log is ~/.AGENTS-temp/defense-factory/janitor/<time>.log; a failed pair does not stop the rest.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PAIRS="${DF_JANITOR_PAIRS:-amit:amit lab:main lab:worker1}"
LOG_DIR="${DF_JANITOR_LOG_DIR:-$HOME/.AGENTS-temp/defense-factory/janitor}"
export AWS_PAGER=""

if [ "${1:-}" = "--show" ]; then
  for pair in $PAIRS; do echo "profile ${pair%%:*}, lab ${pair##*:}: lab/lab.sh down, then status"; done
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
  after="$("$HERE/lab.sh" status 2>&1 | sed -E 's/[0-9]{12}/<account>/g')"
  echo "$after" >> "$LOG"
  if echo "$after" | grep -qE 'Stack .*: NONE|does not exist|state: NONE|NONE'; then say "   read back: NONE"; else say "   NOT NONE: look at $LOG"; bad=1; fi
done
say "done, exit $bad"
exit "$bad"
