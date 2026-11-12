#!/bin/bash
# Defense Factory lab, team memory (Goal 31, Issue #168): the one shared table, in the free lab account only.
#
#   lab/team-memory.sh up       Creates the stack: one DynamoDB table (pay per request). No IAM.
#   lab/team-memory.sh status   Read-only: the stack and how many lines the table holds.
#   lab/team-memory.sh down     Deletes the stack and the table, and reads the deletion back. The memory in it is gone.
# A bridge uses the table when it runs with DF_TEAM_MEMORY=1. Every lab shares this one table (like the base stack).
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

STACK="defense-factory-team-memory"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
HERE="$(cd "$(dirname "$0")" && pwd)"

die() { echo "STOP: $*" >&2; exit 1; }
say() { echo "$(TZ=Asia/Singapore date '+%H:%M:%S SGT') $*"; }

check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  local expected actual
  expected="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  actual="$(aws sts get-caller-identity --query Account --output text)" || die "Could not read the AWS identity."
  [ "$actual" = "$expected" ] || die "This is not the personal lab account. Nothing was run."
}

stack_status() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "NONE"; }

cmd_status() {
  check_account
  local s; s="$(stack_status)"
  echo "Stack $STACK: $s"
  [ "$s" = "CREATE_COMPLETE" ] && echo "Lines in the table: $(aws dynamodb scan --table-name "$STACK" --select COUNT --query Count --output text)"
  return 0
}

cmd_up() {
  check_account
  [ "$(stack_status)" = "NONE" ] || die "Stack $STACK is already there ($(stack_status)). Run: lab/team-memory.sh status"
  say "Creating the stack (one table)"
  aws cloudformation create-stack --stack-name "$STACK" --template-body "file://$HERE/team-memory.yaml" --on-failure DELETE \
    --tags Key=project,Value=defense-factory Key=owner,Value=amit Key=environment,Value=lab Key=purpose,Value=team-memory \
      Key=TTL,Value=keep "Key=Name,Value=$STACK" "Key=created,Value=$(date -u +%F)" Key=issue,Value=168 \
    --query StackId --output text > /dev/null
  aws cloudformation wait stack-create-complete --stack-name "$STACK" || die "The stack did not complete. It deletes itself on failure. Check: lab/team-memory.sh status"
  say "Created. Read back from AWS:"
  cmd_status
}

cmd_down() {
  check_account
  [ "$(stack_status)" != "NONE" ] || { echo "Stack $STACK: NONE. Nothing to delete."; return 0; }
  say "Deleting the stack and its table"
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" || die "The stack was not deleted. Look at it in CloudFormation."
  say "Read back: stack $(stack_status); tables named $STACK: $(aws dynamodb list-tables --query "length(TableNames[?@=='$STACK'])" --output text)"
}

case "${1:-}" in
  up) cmd_up ;;
  status) cmd_status ;;
  down) cmd_down ;;
  *) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
