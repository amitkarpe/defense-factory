#!/bin/sh
# Goal B2 (#449): the AI reader's own roles are denied every write that could change our servers, storage, IAM or tables.
# Read only: IAM's policy simulator (iam:SimulatePrincipalPolicy) changes nothing. The caller's AWS_PROFILE and AWS_REGION are used (lab/e2e.sh).
# The role names are written, one per line, to the file named by the first argument (step 6t asks CloudTrail about them).
# Three roles can act for the reader (bridge/agent.ts): the Runtime adapter's role, the dfg38 Harness's execution role, and the older
# advisory Harness's role (used with DF_READER=harness or when the Runtime is not READY). All three are checked: a superset is stricter,
# so no readiness logic is needed. The Runtime and the dfg38 Harness must exist; the older Harness is skipped (said aloud) when it is not deployed.
# The names are looked up, not kept here.
# The simulation asks about any resource (*). A role that allowed a write on one named resource would show as implicitDeny here, so the
# role's real policy was also read once (iam get-role-policy) when this step was written: no ec2, ssm, s3 write, iam or dynamodb statement at all.
# A check of the policy (identity policy only, static): it says what the policy denies, not what AWS did; step 6t reads that from CloudTrail.
# Exit 0 only when every action is implicitDeny or explicitDeny on every role. Names and decisions only are printed (no account number).
RUNTIME="${DF_READER_RUNTIME:-dfg38_default_reader_api}"; HARNESS="${DF_READER_HARNESS:-dfg38_default_reader}"; OLD_HARNESS="${DF_ADVISORY_HARNESS:-defense_factory_advisory_reader}"
ACTIONS="ec2:RunInstances ec2:TerminateInstances ssm:SendCommand ssm:StartSession s3:PutObject iam:PutRolePolicy dynamodb:PutItem sts:AssumeRole lambda:UpdateFunctionCode lambda:InvokeFunction ecr:PutImage ecr:BatchDeleteImage"
ROLES_FILE="${1:-}"; [ -z "$ROLES_FILE" ] || : > "$ROLES_FILE"
rt="$(aws bedrock-agentcore-control list-agent-runtimes --query "agentRuntimes[?agentRuntimeName=='$RUNTIME'].agentRuntimeId|[0]" --output text 2>/dev/null)"
hn="$(aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$HARNESS'].harnessId|[0]" --output text 2>/dev/null)"
[ -n "$rt" ] && [ "$rt" != "None" ] && [ -n "$hn" ] && [ "$hn" != "None" ] || { echo "STOP: the reader's Runtime ($RUNTIME) or Harness ($HARNESS) was not found." >&2; exit 1; }
roles="$(aws bedrock-agentcore-control get-agent-runtime --agent-runtime-id "$rt" --query roleArn --output text 2>/dev/null) $(aws bedrock-agentcore-control get-harness --harness-id "$hn" --query harness.executionRoleArn --output text 2>/dev/null)"
oh="$(aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$OLD_HARNESS'].harnessId|[0]" --output text 2>/dev/null)"
if [ -n "$oh" ] && [ "$oh" != "None" ]; then roles="$roles $(aws bedrock-agentcore-control get-harness --harness-id "$oh" --query harness.executionRoleArn --output text 2>/dev/null)"
else echo "    older reader ($OLD_HARNESS): not deployed, no role to check"; fi
bad=0
for arn in $roles; do
  case "$arn" in arn:aws:iam::*:role/*) ;; *) echo "STOP: no role was found for the reader." >&2; exit 1;; esac
  # shellcheck disable=SC2086
  rows="$(aws iam simulate-principal-policy --policy-source-arn "$arn" --action-names $ACTIONS --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text 2>&1)" || { echo "STOP: the policy simulator did not answer: $(echo "$rows" | sed -E 's/[0-9]{12}/<acct>/g' | head -1)" >&2; exit 1; }
  short="$(echo "$arn" | sed -E 's/.*role\///' | cut -c1-56)"
  [ -z "$ROLES_FILE" ] || echo "${arn##*/}" >> "$ROLES_FILE"
  allowed="$(echo "$rows" | grep -Ev '	(implicitDeny|explicitDeny)$' || true)"
  n="$(echo "$rows" | grep -c .)"
  if [ -n "$allowed" ] || [ "$n" -ne "$(echo $ACTIONS | wc -w | tr -d ' ')" ]; then echo "    reader role $short: NOT DENIED: $allowed" ; bad=1
  else echo "    reader role $short: $n of $n write actions denied by the policy (ec2, ssm send and session, s3 put, iam put policy, dynamodb put, assume role, lambda, ecr)"; fi
done
exit "$bad"
