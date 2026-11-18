#!/bin/bash
# Defense Factory lab, SPIKE (Goal 5, milestone 5): one Amazon Bedrock knowledge base over the
# sample notices, to measure it against the local memory on the same ten pairs.
#
#   lab/kb.sh up        Creates one stack: a bucket, a vector index, ONE IAM ROLE, a knowledge base. Nothing else.
#   lab/kb.sh load      Puts the earlier sample notices in the bucket and lets the knowledge base read them.
#   lab/kb.sh measure   Read-only. Asks the knowledge base about each later notice of the ten pairs. Writes the result.
#   lab/kb.sh status    Read-only.
#   lab/kb.sh down      Deletes everything, the role included, and reads the deletion back.
# Authority: POLICY.md. `up` creates an IAM role: run it only with the owner's yes for this spike (Issue 20).
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

STACK="defense-factory-kb"
ROLE="defense-factory-kb"
VECTORS="defense-factory-kb-vectors"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
# Shared by every lab (Goal 19): the knowledge base spike and its role stay one per account, so no lab adds IAM. Only the evidence folder follows DF_LAB_NAME.
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB="$(node "$HERE/tools/lab-name.ts" shell | sed -n 's/^LAB=//p')"
[ -n "$LAB" ] || exit 1
# Lab 2 (#475): a lab whose row in lab/labs.json says ai "off" makes no Bedrock or AgentCore call. This stops before the first one.
[ "$(DF_LAB_NAME="$LAB" node "$HERE/tools/lab-name.ts" shell | sed -n 's/^AI=//p')" != "off" ] || { echo "STOP: the AI is switched off in lab $LAB (lab/labs.json). Nothing was run." >&2; exit 1; }
EVIDENCE_DIR="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}"
SAMPLES="$HERE/scenarios"

die() { echo "STOP: $*" >&2; exit 1; }
say() { echo "$(TZ=Asia/Singapore date '+%H:%M:%S SGT') $*"; }
record() { mkdir -p "$EVIDENCE_DIR"; echo "$(date -u +%FT%TZ) kb $*" >> "$EVIDENCE_DIR/record.log"; }

check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  local expected actual
  expected="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  actual="$(aws sts get-caller-identity --query Account --output text)" || die "Could not read the AWS identity."
  [ "$actual" = "$expected" ] || die "This is not the personal lab account. Nothing was run."
}

stack_status() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "NONE"; }
output() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey==\`$1\`]|[0].OutputValue" --output text; }
# The earlier notice of each pair, once each: these are what the memory already holds.
earlier() { python3 -c 'import json,sys; print("\n".join(sorted({p["a"] for p in json.load(open(sys.argv[1]))["pairs"]})))' "$SAMPLES/memory/pairs.json"; }

cmd_up() {
  check_account
  [ "$(stack_status)" = "NONE" ] || die "Stack $STACK is already there ($(stack_status)). Run: lab/kb.sh status, or lab/kb.sh down."
  local created ttl; created="$(date -u +%F)"; ttl="$(date -u -v+1d +%F 2>/dev/null || date -u -d '+1 day' +%F)"
  say "Creating the stack (bucket, vector index, one IAM role, knowledge base)"
  aws cloudformation create-stack --stack-name "$STACK" --template-body "file://$HERE/kb.yaml" \
    --capabilities CAPABILITY_NAMED_IAM --on-failure DELETE \
    --tags Key=owner,Value=amit Key=project,Value=defense-factory Key=environment,Value=lab \
      Key=purpose,Value=knowledge-base-spike Key=phase,Value=2 Key=version,Value=1 \
      Key=created,Value="$created" Key=TTL,Value="$ttl" Key=Name,Value="$STACK" Key=cleanup,Value=delete \
    --query StackId --output text > /dev/null
  record "stack requested: $STACK (creates role $ROLE)"
  aws cloudformation wait stack-create-complete --stack-name "$STACK" || die "The stack did not complete. It deletes itself on failure. Check: lab/kb.sh status"
  say "Created. Read back from AWS:"
  cmd_status
  echo "Role policy (actions only):"
  aws iam get-role-policy --role-name "$ROLE" --policy-name OneBucketOneIndexOneModel --query 'PolicyDocument.Statement[].Action' --output json | tr -d '\n ' ; echo
}

cmd_load() {
  check_account
  [ "$(stack_status)" = "CREATE_COMPLETE" ] || die "No knowledge base. Run: lab/kb.sh up"
  local bucket kb ds; bucket="$(output Bucket)"; kb="$(output KnowledgeBaseId)"; ds="$(output DataSourceId)"
  say "Loading the earlier sample notices"
  earlier | while read -r f; do aws s3 cp --only-show-errors "$SAMPLES/$f" "s3://$bucket/$(basename "$f")"; echo "    $f"; done
  local job; job="$(aws bedrock-agent start-ingestion-job --knowledge-base-id "$kb" --data-source-id "$ds" --query 'ingestionJob.ingestionJobId' --output text)"
  record "ingestion job started"
  local state="" i
  for i in $(seq 1 60); do
    state="$(aws bedrock-agent get-ingestion-job --knowledge-base-id "$kb" --data-source-id "$ds" --ingestion-job-id "$job" --query 'ingestionJob.status' --output text)"
    case "$state" in COMPLETE|FAILED|STOPPED) break ;; esac
    sleep 5
  done
  say "Ingestion: $state"
  aws bedrock-agent get-ingestion-job --knowledge-base-id "$kb" --data-source-id "$ds" --ingestion-job-id "$job" \
    --query 'ingestionJob.{scanned:statistics.numberOfDocumentsScanned,indexed:statistics.numberOfNewDocumentsIndexed,failed:statistics.numberOfDocumentsFailed,reasons:failureReasons}' --output json
  [ "$state" = "COMPLETE" ] || die "The notices were not loaded. Run lab/kb.sh down when done looking."
  record "ingestion complete"
}

cmd_measure() {
  check_account
  [ "$(stack_status)" = "CREATE_COMPLETE" ] || die "No knowledge base. Run: lab/kb.sh up"
  local out; out="${DF_KB_OUT:-$EVIDENCE_DIR/kb-$(date -u +%Y%m%dT%H%M%SZ)}"; mkdir -p "$out"
  python3 "$HERE/tools/kb-measure.py" "$(output KnowledgeBaseId)" "$SAMPLES" "$out"
  say "Result: $out/kb-result.md"
}

cmd_status() {
  check_account
  echo "Stack $STACK: $(stack_status)"
  echo "Role $ROLE: $(aws iam get-role --role-name "$ROLE" --query 'Role.RoleName' --output text 2>/dev/null || echo NONE)"
  echo "Knowledge bases named defense-factory*: $(aws bedrock-agent list-knowledge-bases --query "length(knowledgeBaseSummaries[?starts_with(name,'defense-factory')])" --output text)"
  echo "Vector buckets named defense-factory*: $(aws s3vectors list-vector-buckets --query "length(vectorBuckets[?starts_with(vectorBucketName,'defense-factory')])" --output text)"
  echo "Buckets named defense-factory-kb*: $(aws s3api list-buckets --query "length(Buckets[?starts_with(Name,'defense-factory-kb')])" --output text)"
}

cmd_down() {
  check_account
  if [ "$(stack_status)" != "NONE" ]; then
    local bucket; bucket="$(output Bucket)"
    if [ -n "$bucket" ] && [ "$bucket" != "None" ]; then aws s3 rm --only-show-errors --recursive "s3://$bucket" || true; fi
    aws cloudformation delete-stack --stack-name "$STACK"
    record "stack delete requested: $STACK"
    say "Deleting. Waiting..."
    aws cloudformation wait stack-delete-complete --stack-name "$STACK" || die "The stack is not deleted. Check: lab/kb.sh status"
  fi
  say "Read back from AWS:"
  cmd_status
}

case "${1:-}" in
  up) cmd_up ;;
  load) cmd_load ;;
  measure) cmd_measure ;;
  status) cmd_status ;;
  down) cmd_down ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
