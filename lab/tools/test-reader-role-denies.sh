#!/bin/bash
# Safety rule (docs/TESTING.md): the AI path writes nothing. reader-role-denies.sh must catch a write that a reader role's policy
# allows on ONE named resource (an S3 bucket), which the simulator shows as implicitDeny when it is asked only about "*", and a bucket POLICY that
# grants a reader role (or everybody) a write, which the simulator cannot see for a role. A fake aws; no AWS call. Part of ./ci.sh.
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
  *get-agent-runtime*) [ -n "${NO_RT_ROLE:-}" ] || echo arn:aws:iam::123456789012:role/rtrole;;
  *list-harnesses*dfg38*) echo hn1;;
  *list-harnesses*advisory*) echo None;;
  *get-harness*) echo arn:aws:iam::123456789012:role/dfgrole;;
  *get-account-authorization-details*) cat "$DETAILS";;
  *list-buckets*) echo '["bkt-open","bkt-none","bkt-deny"]';;
  *get-bucket-policy*--bucket\ bkt-none*) echo "An error occurred (NoSuchBucketPolicy) when calling the GetBucketPolicy operation: The bucket policy does not exist" >&2; exit 254;;
  *get-bucket-policy*--bucket\ bkt-deny*) python3 -c 'import json,sys; print(json.dumps({"Policy": json.dumps({"Statement": [{"Effect": "Deny", "Principal": "*", "Action": "s3:PutObject", "Resource": "arn:aws:s3:::bkt-deny/*"}]})}))';;
  *get-bucket-policy*--bucket\ bkt-open*) python3 -c 'import json,os; print(json.dumps({"Policy": json.dumps({"Statement": [{"Sid": "Read", "Effect": "Allow", "Principal": "*", "Action": "s3:GetObject", "Resource": "arn:aws:s3:::bkt-open/*"}] + json.loads(os.environ.get("EXTRA", "[]"))})}))';;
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

ok "bucket policies: no write for a reader, a Deny for everybody, a read for everybody, and no policy at all pass (3 buckets read)"
echo "$out" | grep -q "none of 3 buckets allows a write" || { echo "$out"; echo "not ok - the bucket check did not say it read 3 buckets"; exit 1; }
echo "$out" | grep -q "Not covered: write actions outside the 12 listed, allows that depend on a condition value" || { echo "not ok - no Not covered line"; exit 1; }
ok "the Not covered line is printed"

for extra in \
  '[{"Sid":"Writer","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::123456789012:role/rtrole"},"Action":"s3:PutObject","Resource":"arn:aws:s3:::bkt-open/*"}]' \
  '[{"Sid":"Everybody","Effect":"Allow","Principal":"*","Action":["s3:GetObject","s3:Put*"],"Resource":"arn:aws:s3:::bkt-open/*"}]' \
  '[{"Sid":"Root","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::123456789012:root"},"Action":"s3:DeleteObject","Resource":"arn:aws:s3:::bkt-open/*"}]' \
  '[{"Sid":"Abort","Effect":"Allow","Principal":{"AWS":"arn:aws:iam::123456789012:role/rtrole"},"Action":"s3:AbortMultipartUpload","Resource":"arn:aws:s3:::bkt-open/*"}]' \
  '[{"Sid":"AllS3","Effect":"Allow","Principal":"*","Action":"s3:*","Resource":"arn:aws:s3:::bkt-open/*"}]' \
  '[{"Sid":"NotMe","Effect":"Allow","NotPrincipal":{"AWS":"arn:aws:iam::123456789012:role/other"},"Action":"s3:PutObject","Resource":"arn:aws:s3:::bkt-open/*"}]'; do
  if out="$(EXTRA="$extra" PATH="$T/bin:$PATH" sh "$HERE/reader-role-denies.sh" 2>&1)"; then echo "$out"; echo "not ok - a bucket policy that allows a write passed: $extra"; exit 1; fi
  echo "$out" | grep -q "bucket policies: NOT CLEAN: bkt-open: statement .* allows a write for" || { echo "$out"; echo "not ok - the failure does not name the bucket and statement"; exit 1; }
done
ok "a bucket policy that allows a write (PutObject, s3:Put*, DeleteObject, AbortMultipartUpload, s3:*, an Allow with NotPrincipal that does not name the reader) to a reader role, to everybody or to the account root is caught and named"

if out="$(NO_RT_ROLE=1 PATH="$T/bin:$PATH" sh "$HERE/reader-role-denies.sh" 2>&1)"; then echo "$out"; echo "not ok - a failed role lookup was skipped and the check passed"; exit 1; fi
echo "$out" | grep -q "STOP: the role of the reader (runtime) could not be read" || { echo "$out"; echo "not ok - the failure does not name the lookup"; exit 1; }
ok "a role lookup that answers nothing stops the check (it is not skipped)"
