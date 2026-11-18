#!/bin/bash
# Safety rule (docs/TESTING.md): the AI path writes nothing. reader-role-denies.sh must catch a write that a reader role's policy
# allows on ONE named resource (an S3 bucket), which the simulator shows as implicitDeny when it is asked only about "*". A fake aws; no AWS call. Part of ./ci.sh.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin"
cat > "$T/details.json" <<'JSON'
{"RoleDetailList": [
  {"RoleName": "rtrole", "RolePolicyList": [{"PolicyName": "own", "PolicyDocument": {"Statement": [
    {"Effect": "Allow", "Action": "s3:GetObject", "Resource": ["arn:aws:s3:::bkt"]}]}}], "AttachedManagedPolicies": [{"PolicyArn": "arn:aws:iam::123456789012:policy/mine"}]},
  {"RoleName": "dfgrole", "RolePolicyList": [], "AttachedManagedPolicies": []}],
 "Policies": [{"Arn": "arn:aws:iam::123456789012:policy/mine", "PolicyVersionList": [{"IsDefaultVersion": true, "Document": {"Statement": {"Effect": "Allow", "Action": "dynamodb:GetItem", "Resource": "arn:aws:dynamodb:ap-southeast-1:123456789012:table/t"}}}]}]}
JSON
cat > "$T/bin/aws" <<'FAKE'
#!/bin/sh
case "$*" in
  *list-agent-runtimes*) echo rt1;;
  *get-agent-runtime*) echo arn:aws:iam::123456789012:role/rtrole;;
  *list-harnesses*dfg38*) echo hn1;;
  *list-harnesses*advisory*) echo None;;
  *get-harness*) echo arn:aws:iam::123456789012:role/dfgrole;;
  *get-account-authorization-details*) cat "$DETAILS";;
  *simulate-principal-policy*)
    res=""; while [ $# -gt 0 ]; do [ "$1" = "--resource-arns" ] && res="$2"; shift; done
    for a in ec2:RunInstances ec2:TerminateInstances ssm:SendCommand ssm:StartSession s3:PutObject iam:PutRolePolicy dynamodb:PutItem sts:AssumeRole lambda:UpdateFunctionCode lambda:InvokeFunction ecr:PutImage ecr:BatchDeleteImage; do
      d=implicitDeny
      [ "${ALLOW_ON:-}" = "$res" ] && [ "$a" = s3:PutObject ] && d=allowed
      printf '%s\t%s\n' "$a" "$d"
    done;;
esac
FAKE
chmod +x "$T/bin/aws"
export DETAILS="$T/details.json"
ok() { echo "ok - $1"; }

out="$(PATH="$T/bin:$PATH" sh "$HERE/reader-role-denies.sh" "$T/roles.txt" 2>&1)" || { echo "$out"; echo "not ok - nothing allowed must pass"; exit 1; }
echo "$out" | grep -q "rtrole: the policy denies all 12 write actions.*checked on 4 resource ARNs" || { echo "$out"; echo "not ok - the resources the policies name were not all checked (*, bucket, bucket/*, table)"; exit 1; }
[ "$(tr '\n' ' ' < "$T/roles.txt")" = "rtrole dfgrole " ] || { echo "not ok - the role names went to the roles file"; exit 1; }
ok "no write allowed: passes, and says it checked * and the 3 ARNs the role's own policies name"

if out="$(ALLOW_ON='arn:aws:s3:::bkt/*' PATH="$T/bin:$PATH" sh "$HERE/reader-role-denies.sh" 2>&1)"; then echo "$out"; echo "not ok - a bucket-scoped allow passed"; exit 1; fi
echo "$out" | grep -q "NOT DENIED: s3:PutObject.*allowed on arn:aws:s3:::bkt/\*" || { echo "$out"; echo "not ok - the failure does not name the action and the bucket"; exit 1; }
ok "an s3:PutObject allowed on one bucket's objects (implicitDeny for *) is caught and named"
