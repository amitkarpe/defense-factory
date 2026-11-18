#!/bin/bash
# Defense Factory: the AWS role of the local bridge (Goal 15).
# With it the bridge works as the role `defense-factory-bridge`, and AWS's own record (CloudTrail) shows the person
# on the page as the name of the session. Only this account can take the role. No IAM user, no access key.
#
#   lab/bridge-role.sh up       Creates the role (one stack). Safe to run again, also by two labs at once. One account has one AI mode (DenyAi):
#                               an up of the other mode stops before any deploy.
#   lab/bridge-role.sh status   Read-only. Shows the stack, and whether the role can be taken.
#   lab/bridge-role.sh down     Deletes the role. The bridge then works as the lab profile again.
# Authority for these commands is in POLICY.md.
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

STACK="defense-factory-bridge"
ROLE="defense-factory-bridge"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
# Shared by every lab (Goal 19): the bridge role stays one per account, so no lab adds IAM. Only the evidence folder follows DF_LAB_NAME.
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB="$(node "$HERE/tools/lab-name.ts" shell | sed -n 's/^LAB=//p')"
[ -n "$LAB" ] || exit 1
# Lab 2 (#475): the role of an AI-off lab denies Bedrock and AgentCore. The row of the lab in lab/labs.json says so.
DENY_AI="no"; [ "$(node "$HERE/tools/lab-name.ts" shell | sed -n 's/^AI=//p')" != "off" ] || DENY_AI="yes"
EVIDENCE_DIR="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}"

die() { echo "STOP: $*" >&2; exit 1; }
record() { mkdir -p "$EVIDENCE_DIR"; echo "$(date -u +%FT%TZ) bridge-role $*" >> "$EVIDENCE_DIR/record.log"; }

check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  EXPECTED="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  local actual; actual="$(aws sts get-caller-identity --query Account --output text)" || die "Could not read the AWS identity."
  [ "$actual" = "$EXPECTED" ] || die "This is not the personal lab account. Nothing was run."
}

stack_status() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "NONE"; }
# Takes the role once and throws the keys away. Says only yes or no.
can_take() { aws sts assume-role --role-arn "arn:aws:iam::$EXPECTED:role/$ROLE" --role-session-name defense-factory-check --duration-seconds 900 --query 'AssumedRoleUser.AssumedRoleId' --output text > /dev/null 2>&1; }

# Goal 19: two labs can start at the same second. Both would deploy the one shared stack, and CloudFormation refuses the
# second change set (AlreadyExistsException). So "up" runs one at a time on this Mac (a mkdir lock), and it skips the
# deploy when the stack is already complete with this same template (the template-hash tag).
LOCK="${DF_BRIDGE_LOCK:-$HOME/.AGENTS-temp/defense-factory/locks/bridge-role.lock}"
LOCK_WAIT="${DF_BRIDGE_LOCK_WAIT:-600}"     # seconds to wait for another "up"
LOCK_STALE="${DF_BRIDGE_LOCK_STALE:-900}"   # a lock older than this is left over from a run that was stopped
take_lock() {
  mkdir -p "$(dirname "$LOCK")"
  local waited=0 pid at
  until mkdir "$LOCK" 2>/dev/null; do
    read -r pid at < "$LOCK/owner" 2>/dev/null || { pid=""; at=""; }
    # Stale: the owner's process is gone, or the lock is older than LOCK_STALE.
    # An owner line that is still missing after 30 seconds: the run stopped between mkdir and the line.
    if { [ -n "$pid" ] && { ! kill -0 "$pid" 2>/dev/null || [ $(( $(date +%s) - ${at:-0} )) -gt "$LOCK_STALE" ]; }; } \
       || { [ -z "$pid" ] && [ "$waited" -ge 30 ]; }; then
      record "up: a stale lock (process ${pid:-unknown}) was removed"; /bin/rm -rf "$LOCK"; continue
    fi
    [ "$waited" -lt "$LOCK_WAIT" ] || die "Another bridge-role up still runs (lock $LOCK). Nothing was deployed."
    sleep 1; waited=$((waited + 1))
  done
  echo "$$ $(date +%s)" > "$LOCK/owner"
  trap free_lock EXIT
}
free_lock() { /bin/rm -rf "$LOCK"; }
# The hash covers the template and DenyAi, so a change of either deploys again.
template_hash() { { cat "$HERE/bridge-role.yaml"; echo "DenyAi=$DENY_AI"; } | { shasum -a 256 2>/dev/null || sha256sum; } | cut -c1-16; }

# One account, one AI mode (review of #478). The stack and the role are one per account, shared by every lab in it, so the deny of
# Bedrock and AgentCore is a rule of the account: an `up` of the other mode would change it for every lab. It stops instead.
# A stack made before the parameter existed counts as "no".
stack_deny_ai() {
  local v; v="$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='DenyAi'].ParameterValue|[0]" --output text 2>/dev/null || true)"
  case "$v" in "" | None) echo no ;; *) echo "$v" ;; esac
}
check_ai_mode() {
  [ "$(stack_status)" = "NONE" ] && return 0
  local have; have="$(stack_deny_ai)"
  [ "$have" = "$DENY_AI" ] || die "This account's bridge role is already made with DenyAi=$have, and lab $LAB needs DenyAi=$DENY_AI. The role is shared by every lab in the account, so one account has one AI mode. Use another account for this lab, or take the role down first (lab/bridge-role.sh down) when no other lab uses it. Nothing was changed."
}

cmd_up() {
  check_account
  take_lock
  check_ai_mode
  # Lifecycle tags (POLICY): the role is kept on purpose, so its end date is a review date, 90 days after the last "up".
  local created ttl hash soon now now_status now_hash now_ttl
  created="$(date -u +%F)"
  ttl="$(date -u -v+90d +%F 2>/dev/null || date -u -d "+90 days" +%F)"
  soon="$(date -u -v+30d +%F 2>/dev/null || date -u -d "+30 days" +%F)"
  hash="$(template_hash)"
  # status, template-hash, ttl of the stack; NONE when there is no stack.
  now="$(aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].[StackStatus, Tags[?Key=='template-hash'].Value|[0], Tags[?Key=='TTL'].Value|[0]]" --output text 2>/dev/null || echo NONE)"
  read -r now_status now_hash now_ttl <<< "$now"
  # Same template, complete, and the review date is more than 30 days away: nothing to deploy.
  if [[ "$now_status" =~ ^(CREATE|UPDATE)_COMPLETE$ ]] && [ "$now_hash" = "$hash" ] \
     && [[ "$now_ttl" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && [[ "$now_ttl" > "$soon" ]]; then
    record "up: stack $now_status with this template, deploy skipped"
  else
    aws cloudformation deploy --stack-name "$STACK" --template-file "$HERE/bridge-role.yaml" --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
      --parameter-overrides DenyAi="$DENY_AI" \
      --tags project=defense-factory owner=amit environment=lab purpose=bridge-role \
        created="$created" TTL="$ttl" Name="$STACK" cleanup=review template-hash="$hash" > /dev/null
    record "up: stack $(stack_status)"
  fi
  for _ in $(seq 1 12); do can_take && { echo "The bridge role is ready. Start the bridge again to use it."; return 0; }; sleep 5; done
  die "The role was created, but it cannot be taken yet. Try: lab/bridge-role.sh status"
}

cmd_status() {
  check_account
  echo "Stack: $(stack_status)"
  [ "$(stack_status)" = "NONE" ] || echo "AI deny (DenyAi): $(stack_deny_ai)"
  if can_take; then echo "The role can be taken: yes"; else echo "The role can be taken: no"; fi
}

cmd_down() {
  check_account
  [ "$(stack_status)" = "NONE" ] && { echo "Nothing to delete."; return 0; }
  # A rule fix may have turned termination protection on.
  aws cloudformation update-termination-protection --no-enable-termination-protection --stack-name "$STACK" > /dev/null
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK"
  record "down: stack $(stack_status)"
  echo "Deleted. Stack: $(stack_status)"
}

case "${1:-}" in
  up) cmd_up ;;
  status) cmd_status ;;
  down) cmd_down ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
