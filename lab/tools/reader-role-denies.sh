#!/bin/sh
# Goal B2 (#449): the AI reader's own roles are denied every write that could change our servers, storage, IAM or tables.
# Read only: IAM's policy simulator (iam:SimulatePrincipalPolicy) changes nothing. The caller's AWS_PROFILE and AWS_REGION are used (lab/e2e.sh).
# The role names are written, one per line, to the file named by the first argument (step 6t asks CloudTrail about them).
# Three roles can act for the reader (bridge/agent.ts): the Runtime adapter's role, the dfg38 Harness's execution role, and the older
# advisory Harness's role (used with DF_READER=harness or when the Runtime is not READY). All three are checked: a superset is stricter,
# so no readiness logic is needed. The Runtime and the dfg38 Harness must exist; the older Harness is skipped (said aloud) when it is not deployed.
# The names are looked up, not kept here.
# The simulator asks about "*" unless it is given resource ARNs, and a write allowed on ONE named resource (s3:PutObject on a bucket)
# shows as implicitDeny for "*". So each role's own policies are read (reader-role-resources.py) and every write action is simulated on "*"
# AND on every Resource ARN they name (a bucket ARN also gives bucket/*). Any allowed result is a STOP.
# A check of the policy (identity policy only, static): it says what the policy denies, not what AWS did; step 6t reads that from CloudTrail.
# The claim is exactly three things: the roles' identity policies deny the listed writes on the named ARNs; no bucket policy of the account allows a
# write to a reader role, to * or to the account root; and (step 6t) CloudTrail shows no write in the window. Everything else is on the Not covered line.
# Exit 0 only when every action is implicitDeny or explicitDeny on every role. Names and decisions only are printed (no account number).
RUNTIME="${DF_READER_RUNTIME:-dfg38_default_reader_api}"; HARNESS="${DF_READER_HARNESS:-dfg38_default_reader}"; OLD_HARNESS="${DF_ADVISORY_HARNESS:-defense_factory_advisory_reader}"
ACTIONS="ec2:RunInstances ec2:TerminateInstances ssm:SendCommand ssm:StartSession s3:PutObject iam:PutRolePolicy dynamodb:PutItem sts:AssumeRole lambda:UpdateFunctionCode lambda:InvokeFunction ecr:PutImage ecr:BatchDeleteImage"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROLES_FILE="${1:-}"; [ -z "$ROLES_FILE" ] || : > "$ROLES_FILE"
rt="$(aws bedrock-agentcore-control list-agent-runtimes --query "agentRuntimes[?agentRuntimeName=='$RUNTIME'].agentRuntimeId|[0]" --output text 2>/dev/null)"
hn="$(aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$HARNESS'].harnessId|[0]" --output text 2>/dev/null)"
[ -n "$rt" ] && [ "$rt" != "None" ] && [ -n "$hn" ] && [ "$hn" != "None" ] || { echo "STOP: the reader's Runtime ($RUNTIME) or Harness ($HARNESS) was not found." >&2; exit 1; }
# Every role lookup must answer: an empty answer used to vanish in word-splitting, so a failed lookup skipped a role silently.
role_of() { local r; r="$("$@" --output text 2>/dev/null)" || r=""; case "$r" in arn:aws:iam::*:role/*) echo "$r";; *) echo "STOP: the role of the reader ($LOOKUP) could not be read." >&2; return 1;; esac; }
LOOKUP=runtime; r1="$(role_of aws bedrock-agentcore-control get-agent-runtime --agent-runtime-id "$rt" --query roleArn)" || exit 1
LOOKUP=harness; r2="$(role_of aws bedrock-agentcore-control get-harness --harness-id "$hn" --query harness.executionRoleArn)" || exit 1
roles="$r1 $r2"
oh="$(aws bedrock-agentcore-control list-harnesses --query "harnesses[?harnessName=='$OLD_HARNESS'].harnessId|[0]" --output text 2>/dev/null)"
if [ -n "$oh" ] && [ "$oh" != "None" ]; then LOOKUP="older harness"; r3="$(role_of aws bedrock-agentcore-control get-harness --harness-id "$oh" --query harness.executionRoleArn)" || exit 1; roles="$roles $r3"
else echo "    older reader ($OLD_HARNESS): not deployed, no role to check"; fi
bad=0
set -f  # an ARN with a * is a literal here, never a file pattern
NACT="$(echo $ACTIONS | wc -w | tr -d ' ')"
for arn in $roles; do
  case "$arn" in arn:aws:iam::*:role/*) ;; *) echo "STOP: no role was found for the reader." >&2; exit 1;; esac
  res="$(python3 -I "$HERE/reader-role-resources.py" "${arn##*/}")" || { echo "STOP: the role's own policies could not be read." >&2; exit 1; }
  short="$(echo "$arn" | sed -E 's/.*role\///' | cut -c1-56)"
  [ -z "$ROLES_FILE" ] || echo "${arn##*/}" >> "$ROLES_FILE"
  # One simulation for each resource: with several ResourceArns in one call the overall decision could hide one allowed resource.
  checked=0; allowed=""
  # shellcheck disable=SC2086
  for r in '*' $res; do
    rows="$(aws iam simulate-principal-policy --policy-source-arn "$arn" --action-names $ACTIONS --resource-arns "$r" --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text 2>&1)" || { echo "STOP: the policy simulator did not answer: $(echo "$rows" | sed -E 's/[0-9]{12}/<acct>/g' | head -1)" >&2; exit 1; }
    checked=$((checked + 1))
    [ "$(echo "$rows" | grep -c .)" -eq "$NACT" ] || allowed="$allowed (a short answer for $r);"
    bad_rows="$(echo "$rows" | grep -Ev '	(implicitDeny|explicitDeny)$' || true)"
    [ -z "$bad_rows" ] || allowed="$allowed $(echo "$bad_rows" | tr '\t' ' ' | sed -E "s#\$# on $(printf '%s' "$r" | sed -E 's/[0-9]{12}/<acct>/g');#" | tr '\n' ' ')"
  done
  if [ -n "$allowed" ]; then echo "    reader role $short: NOT DENIED:$allowed"; bad=1
  else echo "    reader role $short: the policy denies all $NACT write actions (ec2, ssm send and session, s3 put, iam put policy, dynamodb put, assume role, lambda, ecr), checked on $checked resource ARNs (* and those its own policies name)"; fi
done
# Bucket policies (resource policies): the simulator cannot see them for a role. Every bucket of the account is read; see reader-bucket-policies.py.
# shellcheck disable=SC2086
python3 -I "$HERE/reader-bucket-policies.py" $roles || bad=1
echo "    Not covered: write actions outside the 12 listed, allows that depend on a condition value (the simulator is given none), other resource policies (KMS, SQS, SNS, DynamoDB, Lambda), SCPs and permission boundaries"
exit "$bad"
