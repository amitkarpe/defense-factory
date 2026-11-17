#!/bin/sh
# Goal B2 (#449): the AI reader's own roles are denied every write that could change our servers, storage, IAM or tables.
# Read only: IAM's policy simulator (iam:SimulatePrincipalPolicy) changes nothing. The caller's AWS_PROFILE and AWS_REGION are used (lab/e2e.sh).
# Two roles can act for the reader: the Runtime adapter's role and the Harness's execution role. The names are looked up, not kept here.
# The simulation asks about any resource (*). A role that allowed a write on one named resource would show as implicitDeny here, so the
# role's real policy was also read once (iam get-role-policy) when this step was written: no ec2, ssm, s3 write, iam or dynamodb statement at all.
# Exit 0 only when every action is implicitDeny or explicitDeny on both. Names and decisions only are printed (no account number).
RUNTIME="${DF_READER_RUNTIME:-dfg38_default_reader_api}"; HARNESS="${DF_READER_HARNESS:-dfg38_default_reader}"
ACTIONS="ec2:RunInstances ec2:TerminateInstances ssm:SendCommand s3:PutObject iam:PutRolePolicy dynamodb:PutItem"
rt="$(aws bedrock-agentcore-control list-agent-runtimes --query "agentRuntimes[?agentRuntimeName=='$RUNTIME'].agentRuntimeId|[0]" --output text 2>/dev/null)"
hn="$(aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$HARNESS'].harnessId|[0]" --output text 2>/dev/null)"
[ -n "$rt" ] && [ "$rt" != "None" ] && [ -n "$hn" ] && [ "$hn" != "None" ] || { echo "STOP: the reader's Runtime ($RUNTIME) or Harness ($HARNESS) was not found." >&2; exit 1; }
roles="$(aws bedrock-agentcore-control get-agent-runtime --agent-runtime-id "$rt" --query roleArn --output text 2>/dev/null) $(aws bedrock-agentcore-control get-harness --harness-id "$hn" --query harness.executionRoleArn --output text 2>/dev/null)"
bad=0
for arn in $roles; do
  case "$arn" in arn:aws:iam::*:role/*) ;; *) echo "STOP: no role was found for the reader." >&2; exit 1;; esac
  # shellcheck disable=SC2086
  rows="$(aws iam simulate-principal-policy --policy-source-arn "$arn" --action-names $ACTIONS --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text 2>&1)" || { echo "STOP: the policy simulator did not answer: $(echo "$rows" | sed -E 's/[0-9]{12}/<acct>/g' | head -1)" >&2; exit 1; }
  short="$(echo "$arn" | sed -E 's/.*role\///' | cut -c1-56)"
  allowed="$(echo "$rows" | grep -Ev '	(implicitDeny|explicitDeny)$' || true)"
  n="$(echo "$rows" | grep -c .)"
  if [ -n "$allowed" ] || [ "$n" -ne "$(echo $ACTIONS | wc -w | tr -d ' ')" ]; then echo "    reader role $short: NOT DENIED: $allowed" ; bad=1
  else echo "    reader role $short: $n of $n write actions denied (ec2 run and terminate, ssm send, s3 put, iam put policy, dynamodb put)"; fi
done
exit "$bad"
