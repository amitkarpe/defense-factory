#!/bin/bash
# Defense Factory: lab 2 goes down every night (Issue #475). A launchd job runs this at 23:00 SGT (lab/launchd/).
#
#   lab/nightly-down.sh     Deletes everything lab 2 holds (lab/lab.sh down), then reads the servers and disks back.
#
# The settings of lab 2 are in a private file outside Git: DF_LAB2_ENV, default ~/.config/defense-factory/lab2.env. It sets
# DF_LAB_PROFILE and DF_LAB_ACCOUNT_FILE (both). Without them this script stops: lab.sh would fall back to the default lab.
# It is the lab 2 script only: DF_LAB_NAME is set here, so it never touches another lab.
# The log (~/.AGENTS-temp/defense-factory/lab/lab2/nightly-down-*.log) has account numbers and ARNs replaced before it is written.
# The bridge role stays. Exit 0 only when the delete and the read-back both passed.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
export DF_LAB_NAME="lab2"
ENV_FILE="${DF_LAB2_ENV:-$HOME/.config/defense-factory/lab2.env}"
LOG_DIR="${DF_NIGHTLY_LOG_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/lab2}"
mkdir -p "$LOG_DIR"; chmod 700 "$LOG_DIR"
LOG="$LOG_DIR/nightly-down-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S).log"

# No account number (12 digits) and no ARN reaches the log or the screen.
redact() { sed -E 's/[0-9]{12}/<account>/g; s#arn:aws[a-z-]*:[^ "'"'"',)]*#<arn>#g'; }
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*" | redact | tee -a "$LOG"; }
stop() { say "STOP: $*"; exit 1; }

[ -r "$ENV_FILE" ] || stop "no settings file for lab 2. Nothing was run."
set -a; . "$ENV_FILE"; set +a
[ -n "${DF_LAB_PROFILE:-}" ] && [ -n "${DF_LAB_ACCOUNT_FILE:-}" ] || stop "the settings file does not set both DF_LAB_PROFILE and DF_LAB_ACCOUNT_FILE. Nothing was run."
[ -r "$DF_LAB_ACCOUNT_FILE" ] || stop "the account file of lab 2 cannot be read. Nothing was run."
# lab/lab.sh checks that the caller is the account in that file before it deletes anything.
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}" AWS_DEFAULT_REGION="${DF_LAB_REGION:-ap-southeast-1}" AWS_PAGER=""
eval "$(node "$HERE/tools/lab-name.ts" shell)" || stop "lab 2 is not in lab/labs.json."
[ "$LAB" = "lab2" ] || stop "this script is for lab 2 only."
export DF_LAB_STACK="$STACK"

say "Lab 2 nightly down: start."
bash "$HERE/lab.sh" down 2>&1 | redact | tee -a "$LOG"
down=${PIPESTATUS[0]}
[ "$down" = 0 ] || { say "Lab 2 nightly down: the delete failed (exit $down). Run lab/lab.sh down by hand."; exit 1; }

AWS_PROFILE="$DF_LAB_PROFILE" python3 "$HERE/tools/teardown-readback.py" 2>&1 | redact | tee -a "$LOG"
back=${PIPESTATUS[0]}
[ "$back" = 0 ] || { say "Lab 2 nightly down: the read-back found something left (exit $back)."; exit 1; }
say "Lab 2 nightly down: done. Everything of lab 2 is gone."
