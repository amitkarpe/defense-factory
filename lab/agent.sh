#!/bin/bash
# Defense Factory lab agent: the AI reader for free-text security notices.
# It runs on Amazon Bedrock AgentCore, has no tools, and may call one model only.
#
#   lab/agent.sh up       Creates the role (one stack) and the agent.
#   lab/agent.sh update   Gives the agent the instructions from agent-prompt.txt again, and allows it no tool. The role does not change.
#   lab/agent.sh status   Read-only. Shows both.
#   lab/agent.sh down     Deletes the agent and the role.
# Authority for these commands is in POLICY.md.
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

STACK="defense-factory-agent"
NAME="defense_factory_advisory_reader"
MODEL="${DF_AGENT_MODEL:-global.amazon.nova-2-lite-v1:0}"
# AgentCore gives every agent a shell tool and a file tool unless the list of allowed tools says otherwise.
# This name matches no tool, so the reader is offered none. The bridge sends the same list with every call.
NO_TOOLS="no_tools_allowed"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
# Shared by every lab (Goal 19): the AI reader and its role stay one per account, so no lab adds IAM. Only the evidence folder follows DF_LAB_NAME.
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB="$(node "$HERE/tools/lab-name.ts" shell | sed -n 's/^LAB=//p')"
[ -n "$LAB" ] || exit 1
# Lab 2 (#475): a lab whose row in lab/labs.json says ai "off" makes no Bedrock or AgentCore call. This stops before the first one.
[ "$(DF_LAB_NAME="$LAB" node "$HERE/tools/lab-name.ts" shell | sed -n 's/^AI=//p')" != "off" ] || { echo "STOP: the AI is switched off in lab $LAB (lab/labs.json). Nothing was run." >&2; exit 1; }
EVIDENCE_DIR="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}"

die() { echo "STOP: $*" >&2; exit 1; }
record() { mkdir -p "$EVIDENCE_DIR"; echo "$(date -u +%FT%TZ) agent $*" >> "$EVIDENCE_DIR/record.log"; }

check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  local expected actual
  expected="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  actual="$(aws sts get-caller-identity --query Account --output text)" || die "Could not read the AWS identity."
  [ "$actual" = "$expected" ] || die "This is not the personal lab account. Nothing was run."
}

stack_status() { aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "NONE"; }
agent_id() { aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$NAME']|[0].harnessId" --output text; }
agent_status() { aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$NAME']|[0].status" --output text; }

cmd_up() {
  check_account
  local created; created="$(date -u +%F)"
  if [ "$(stack_status)" = "NONE" ]; then
    aws cloudformation create-stack --stack-name "$STACK" --template-body "file://$HERE/agent.yaml" \
      --capabilities CAPABILITY_NAMED_IAM --on-failure DELETE \
      --tags Key=owner,Value=amit Key=project,Value=defense-factory Key=environment,Value=lab \
        Key=purpose,Value=advisory-reader-agent Key=phase,Value=1 Key=version,Value=1 \
        Key=created,Value="$created" Key=TTL,Value=keep Key=Name,Value="$STACK" Key=cleanup,Value=delete \
      --query StackId --output text > /dev/null
    record "role stack requested: $STACK"
    echo "Creating the role. Waiting..."
    aws cloudformation wait stack-create-complete --stack-name "$STACK"
    sleep 10 # a new role needs a moment before another service can use it
  fi
  local role; role="$(aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs[?OutputKey==`RoleArn`]|[0].OutputValue' --output text)"
  if [ "$(agent_id)" = "None" ]; then
    local prompt; prompt="$(python3 -c 'import json,sys; print(json.dumps([{"text": open(sys.argv[1]).read()}]))' "$HERE/agent-prompt.txt")"
    aws bedrock-agentcore-control create-harness --harness-name "$NAME" --execution-role-arn "$role" \
      --model "{\"bedrockModelConfig\":{\"modelId\":\"$MODEL\",\"maxTokens\":1500,\"temperature\":0}}" \
      --system-prompt "$prompt" --allowed-tools "$NO_TOOLS" --memory '{"disabled":{}}' --max-iterations 1 --max-tokens 1500 --timeout-seconds 60 \
      --tags owner=amit,project=defense-factory,environment=lab,purpose=advisory-reader-agent,created="$created",TTL=keep,Name="$NAME",cleanup=delete \
      --query 'harness.status' --output text > /dev/null
    record "agent requested: $NAME"
  fi
  echo "Waiting until the agent is ready..."
  local i status
  for i in $(seq 1 60); do
    status="$(agent_status)"
    [ "$status" = "READY" ] && break
    case "$status" in *FAILED*) die "The agent could not be created ($status)." ;; esac
    sleep 5
  done
  record "agent status: $(agent_status)"
  cmd_status
}

cmd_update() {
  check_account
  local id; id="$(agent_id)"
  [ "$id" != "None" ] || die "The agent does not exist. Run 'up'."
  local prompt; prompt="$(python3 -c 'import json,sys; print(json.dumps([{"text": open(sys.argv[1]).read()}]))' "$HERE/agent-prompt.txt")"
  aws bedrock-agentcore-control update-harness --harness-id "$id" --system-prompt "$prompt" --allowed-tools "$NO_TOOLS" --query 'harness.status' --output text > /dev/null
  record "agent instructions updated, allowed tools: none ($NO_TOOLS): $NAME"
  echo "Waiting until the agent is ready..."
  local i status
  for i in $(seq 1 60); do
    status="$(agent_status)"
    [ "$status" = "READY" ] && break
    case "$status" in *FAILED*) die "The agent could not be updated ($status)." ;; esac
    sleep 5
  done
  record "agent status: $(agent_status)"
  cmd_status
}

cmd_status() {
  check_account
  echo "Role stack $STACK: $(stack_status)"
  echo "Agent $NAME: $(agent_status)"
  local id; id="$(agent_id)"
  [ "$id" = "None" ] || echo "Allowed tools: $(aws bedrock-agentcore-control get-harness --harness-id "$id" --query 'harness.allowedTools' --output text) (must be $NO_TOOLS: it matches no tool)"
}

cmd_down() {
  check_account
  local id; id="$(agent_id)"
  if [ "$id" != "None" ]; then
    aws bedrock-agentcore-control delete-harness --harness-id "$id" > /dev/null
    record "agent delete requested: $NAME"
    echo "Deleting the agent. Waiting..."
    local i; for i in $(seq 1 60); do [ "$(agent_id)" = "None" ] && break; sleep 5; done
  fi
  if [ "$(stack_status)" != "NONE" ]; then
    # A rule fix from the page can turn on termination protection. "down" is the owner's own delete command, so it turns it off first.
    aws cloudformation update-termination-protection --no-enable-termination-protection --stack-name "$STACK" > /dev/null
    aws cloudformation delete-stack --stack-name "$STACK"
    aws cloudformation wait stack-delete-complete --stack-name "$STACK"
    record "role stack deleted: $STACK"
  fi
  cmd_status
}

case "${1:-}" in
  up) cmd_up ;;
  update) cmd_update ;;
  status) cmd_status ;;
  down) cmd_down ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
