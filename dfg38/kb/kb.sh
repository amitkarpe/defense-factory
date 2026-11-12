#!/bin/bash
# Defense Factory Goal 38 M3: ONE managed Bedrock knowledge base over a few public/synthetic documents (lab account only).
#   kb.sh up      stack (bucket + one role) + managed knowledge base + S3 data source; IDs go to a private file, never to Git
#   kb.sh load    copies ./corpus to the bucket and runs one ingestion job; prints the result
#   kb.sh status  read-only
#   kb.sh down    deletes the data source, the knowledge base, the bucket content and the stack; reads the result back
set -euo pipefail
export AWS_PROFILE=lab AWS_REGION=ap-southeast-1 AWS_DEFAULT_REGION=ap-southeast-1 AWS_PAGER=""
STACK=dfg38-kb
HERE="$(cd "$(dirname "$0")" && pwd)"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
ENVF="${DF_KB_ENV:-$HOME/.AGENTS-temp/defense-factory/goal38/kb.env}" # KB_ID, DS_ID: private
say() { echo "$(TZ=Asia/Singapore date '+%H:%M:%S SGT') $*"; }
die() { echo "STOP: $*" >&2; exit 1; }
check_account() {
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file. Nothing was run."
  [ "$(aws sts get-caller-identity --query Account --output text)" = "$(tr -d '[:space:]' < "$ACCOUNT_FILE")" ] || die "This is not the personal lab account. Nothing was run."
}
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey==\`$1\`]|[0].OutputValue" --output text; }
tags() { local d; d="$(date -u +%F)"; echo "Key=project,Value=defense-factory-g38 Key=owner,Value=amit Key=environment,Value=lab Key=created,Value=$d Key=TTL,Value=$(date -u -v+7d +%F 2>/dev/null || date -u -d '+7 days' +%F) Key=cleanup,Value=delete"; }
load_env() { [ -r "$ENVF" ] && . "$ENVF" || die "No kb.env. Run: kb.sh up"; }

cmd_up() {
  check_account
  mkdir -p "$(dirname "$ENVF")"
  [ ! -r "$ENVF" ] || die "kb.env exists already. Run: kb.sh status, or kb.sh down."
  say "stack (bucket + one role)"
  # shellcheck disable=SC2046
  aws cloudformation deploy --stack-name "$STACK" --template-file "$HERE/kb.yaml" --capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset --tags $(tags | sed 's/Key=//g; s/,Value=/=/g') > /dev/null
  local role bucket acct kb ds
  role="$(out RoleArn)"; bucket="$(out Bucket)"; acct="$(aws sts get-caller-identity --query Account --output text)"
  sleep 10 # a new role needs a few seconds to be usable
  say "managed knowledge base"
  ttl="$(date -u -v+7d +%F 2>/dev/null || date -u -d '+7 days' +%F)"
  kb="$(aws bedrock-agent create-knowledge-base --name dfg38-docs --role-arn "$role" \
    --knowledge-base-configuration '{"type":"MANAGED","managedKnowledgeBaseConfiguration":{"embeddingModelType":"MANAGED"}}' \
    --tags project=defense-factory-g38,owner=amit,environment=lab,TTL=$ttl,cleanup=delete --query 'knowledgeBase.knowledgeBaseId' --output text)"
  echo "KB_ID=$kb" > "$ENVF"
  until [ "$(aws bedrock-agent get-knowledge-base --knowledge-base-id "$kb" --query 'knowledgeBase.status' --output text)" != "CREATING" ]; do sleep 10; done
  say "data source"
  ds="$(aws bedrock-agent create-data-source --name dfg38-corpus --knowledge-base-id "$kb" --data-deletion-policy DELETE \
    --vector-ingestion-configuration '{"parsingConfiguration":{"parsingStrategy":"SMART_PARSING"}}' \
    --data-source-configuration "{\"type\":\"MANAGED_KNOWLEDGE_BASE_CONNECTOR\",\"managedKnowledgeBaseConnectorConfiguration\":{\"connectorParameters\":{\"type\":\"S3\",\"version\":\"1\",\"connectionConfiguration\":{\"bucketName\":\"$bucket\",\"bucketOwnerAccountId\":\"$acct\"}}}}" \
    --query 'dataSource.dataSourceId' --output text)"
  echo "DS_ID=$ds" >> "$ENVF"
  cmd_status
}
cmd_load() {
  check_account; load_env
  aws s3 sync "$HERE/corpus/" "s3://$(out Bucket)/corpus/" --only-show-errors --delete
  local job
  job="$(aws bedrock-agent start-ingestion-job --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" --query 'ingestionJob.ingestionJobId' --output text)"
  local st
  while :; do # one status read per round, so the check and the test see the same value
    st="$(aws bedrock-agent get-ingestion-job --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" --ingestion-job-id "$job" --query 'ingestionJob.status' --output text)"
    case "$st" in STARTING|IN_PROGRESS) sleep 10;; *) break;; esac
  done
  aws bedrock-agent get-ingestion-job --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" --ingestion-job-id "$job" --query 'ingestionJob.{status:status,statistics:statistics}' --output json
}
cmd_status() {
  check_account; load_env
  aws bedrock-agent get-knowledge-base --knowledge-base-id "$KB_ID" --query 'knowledgeBase.{name:name,status:status,kind:knowledgeBaseConfiguration.type}' --output json
  aws bedrock-agent get-data-source --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" --query 'dataSource.{name:name,status:status}' --output json
}
# A delete that fails for a real reason stops the teardown and keeps kb.env (the ids are the only way back to the knowledge base). "Not found" means already gone.
gone() { local out; if out="$("$@" 2>&1)"; then return 1; fi; case "$out" in *ResourceNotFoundException*) return 0;; *) die "unexpected answer: ${out:0:200}";; esac; }
cmd_down() {
  check_account
  if [ -r "$ENVF" ]; then
    . "$ENVF"
    local out i
    if ! out="$(aws bedrock-agent delete-data-source --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" 2>&1)"; then
      case "$out" in *ResourceNotFoundException*) ;; *) die "data source not deleted (kb.env kept): ${out:0:200}";; esac
    fi
    for i in $(seq 1 30); do gone aws bedrock-agent get-data-source --knowledge-base-id "$KB_ID" --data-source-id "$DS_ID" && break; sleep 10; done
    if ! out="$(aws bedrock-agent delete-knowledge-base --knowledge-base-id "$KB_ID" 2>&1)"; then
      case "$out" in *ResourceNotFoundException*) ;; *) die "knowledge base not deleted (kb.env kept): ${out:0:200}";; esac
    fi
    for i in $(seq 1 60); do gone aws bedrock-agent get-knowledge-base --knowledge-base-id "$KB_ID" && break; sleep 10; done
    gone aws bedrock-agent get-knowledge-base --knowledge-base-id "$KB_ID" || die "knowledge base still there after 10 minutes (kb.env kept)"
  fi
  aws s3 rm "s3://$(out Bucket)" --recursive --only-show-errors || true # a bucket that is not empty makes the stack delete fail below, loudly
  aws cloudformation delete-stack --stack-name "$STACK"; aws cloudformation wait stack-delete-complete --stack-name "$STACK"
  rm -f "$ENVF"
  say "down: stack and knowledge base removed (read back: knowledge base gone)"
}
case "${1:-}" in up) cmd_up;; load) cmd_load;; status) cmd_status;; down) cmd_down;; *) echo "usage: kb.sh up|load|status|down"; exit 2;; esac
