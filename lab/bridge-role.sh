#!/bin/bash
# Defense Factory: the AWS role of the local bridge (Goal 15).
# With it the bridge works as the role `defense-factory-bridge`, and AWS's own record (CloudTrail) shows the person
# on the page as the name of the session. Only this account can take the role. No IAM user, no access key.
#
#   lab/bridge-role.sh up       Creates the role (one stack). Safe to run again.
#   lab/bridge-role.sh status   Read-only. Shows the stack, and whether the role can be taken.
#   lab/bridge-role.sh down     Deletes the role. The bridge then works as the lab profile again.
# Authority for these commands is in POLICY.md.
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-amit}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

STACK="defense-factory-bridge"
ROLE="defense-factory-bridge"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
# Shared by every lab (Goal 19): the bridge role stay one per account, so no lab adds IAM. Only the evidence folder follows DF_LAB_NAME.
LAB="$(node "$(cd "$(dirname "$0")" && pwd)/tools/lab-name.ts" shell | sed -n 's/^LAB=//p')"
[ -n "$LAB" ] || exit 1
EVIDENCE_DIR="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}"
HERE="$(cd "$(dirname "$0")" && pwd)"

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

cmd_up() {
  check_account
  # Lifecycle tags (POLICY): the role is kept on purpose, so its end date is a review date, 90 days after the last "up".
  local created ttl
  created="$(date -u +%F)"
  ttl="$(date -u -v+90d +%F 2>/dev/null || date -u -d "+90 days" +%F)"
  aws cloudformation deploy --stack-name "$STACK" --template-file "$HERE/bridge-role.yaml" --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
    --tags project=defense-factory owner=amit environment=lab purpose=bridge-role \
      created="$created" ttl="$ttl" cleanup=review > /dev/null
  record "up: stack $(stack_status)"
  for _ in $(seq 1 12); do can_take && { echo "The bridge role is ready. Start the bridge again to use it."; return 0; }; sleep 5; done
  die "The role was created, but it cannot be taken yet. Try: lab/bridge-role.sh status"
}

cmd_status() {
  check_account
  echo "Stack: $(stack_status)"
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
