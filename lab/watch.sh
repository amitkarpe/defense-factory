#!/bin/bash
# Defense Factory: watch only (Goal AE, #626), in the personal lab.
#
#   lab/watch.sh up      The read-only role and three small stand-in servers (one stack). They shut down after 3 hours.
#   lab/watch.sh scan    The stand-in fleet's OWNER runs a Patch Manager scan on its two managed servers. The product never does this.
#   lab/watch.sh prove   Takes the read-only role and tries two writes on a stand-in server. AWS must refuse both.
#   lab/watch.sh down    Deletes the stack and reads back that nothing is left.
# Authority for these commands is in POLICY.md (personal lab).
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""
STACK="defense-factory-watched"
ROLE_STACK="defense-factory-watch-role"
IMAGE_NAME="${DF_LAB_IMAGE_NAME:-al2023-ami-2023.7.20250512.0-kernel-6.1-x86_64}"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"

die() { echo "STOP: $*" >&2; exit 1; }
check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  EXPECTED="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  [ "$(aws sts get-caller-identity --query Account --output text)" = "$EXPECTED" ] || die "This is not the personal lab account. Nothing was run."
}
fleet_id() { # fleet_id <name>
  aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=tag:Name,Values=$1" "Name=instance-state-name,Values=running" \
    --query 'Reservations[0].Instances[0].InstanceId' --output text
}

cmd_up() {
  check_account
  local vpc azs subnet image review
  vpc="$(aws ec2 describe-vpcs --filters "Name=is-default,Values=true" --query 'Vpcs[0].VpcId' --output text)"
  [ "$vpc" != "None" ] || die "This account has no default network."
  azs="$(aws ec2 describe-instance-type-offerings --location-type availability-zone --filters "Name=instance-type,Values=t3.small" --query 'InstanceTypeOfferings[].Location' --output text | tr '\t' ',')"
  subnet="$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$vpc" "Name=map-public-ip-on-launch,Values=true" "Name=availability-zone,Values=$azs" --query 'sort_by(Subnets,&AvailabilityZone)[0].SubnetId' --output text)"
  [ "$subnet" != "None" ] || die "No public subnet that offers the server type."
  image="$(aws ec2 describe-images --owners amazon --include-deprecated --filters "Name=name,Values=$IMAGE_NAME" --query 'Images[0].ImageId' --output text)"
  [ "$image" != "None" ] || die "Image '$IMAGE_NAME' not found."
  review="$(date -v+1d +%d-%m-%y 2>/dev/null || date -d '+1 day' +%d-%m-%y)"
  aws cloudformation deploy --stack-name "$ROLE_STACK" --template-file "$(dirname "$0")/watch-role.yaml" --capabilities CAPABILITY_NAMED_IAM \
    --tags project=defense-factory-watched owner=amit environment=lab
  aws cloudformation deploy --stack-name "$STACK" --template-file "$(dirname "$0")/watch.yaml" \
    --parameter-overrides "VpcId=$vpc" "SubnetId=$subnet" "ImageId=$image" "ReviewDate=$review" \
    --tags project=defense-factory-watched owner=amit environment=lab
  echo "Up. Next: lab/watch.sh scan"
}

cmd_scan() {
  check_account
  local name id cid status i
  for name in fleet-web fleet-report; do
    id="$(fleet_id "$name")"
    [ "$id" != "None" ] || die "$name is not running."
    for i in $(seq 1 60); do
      [ "$(aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$id" --query 'InstanceInformationList[0].PingStatus' --output text)" = "Online" ] && break
      sleep 5
    done
    cid="$(aws ssm send-command --instance-ids "$id" --document-name AWS-RunPatchBaseline --parameters '{"Operation":["Scan"]}' --query Command.CommandId --output text)"
    status=Pending
    for i in $(seq 1 90); do
      status="$(aws ssm get-command-invocation --command-id "$cid" --instance-id "$id" --query Status --output text 2>/dev/null || echo Pending)"
      case "$status" in Success | Failed | Cancelled | TimedOut) break ;; esac
      sleep 5
    done
    echo "$name: scan $status"
  done
}

cmd_prove() {
  check_account
  local id keys out
  id="$(fleet_id fleet-web)"
  [ "$id" != "None" ] || die "fleet-web is not running."
  keys="$(aws sts assume-role --role-arn "arn:aws:iam::$EXPECTED:role/defense-factory-watch" --role-session-name defense-factory-watch-proof --duration-seconds 900 \
    --query 'Credentials.[AccessKeyId,SecretAccessKey,SessionToken]' --output text)" || die "The read-only role could not be taken."
  read -r k s t <<<"$keys"
  as_watch() { env -u AWS_PROFILE AWS_ACCESS_KEY_ID="$k" AWS_SECRET_ACCESS_KEY="$s" AWS_SESSION_TOKEN="$t" aws "$@"; }
  echo "Read with the role: $(as_watch ec2 describe-instances --instance-ids "$id" --query 'Reservations[0].Instances[0].State.Name' --output text)"
  if out="$(as_watch ec2 create-tags --resources "$id" --tags Key=df-write-test,Value=no 2>&1)"; then die "AWS allowed a tag write. The role is not read-only."; fi
  grep -q 'UnauthorizedOperation\|AccessDenied' <<<"$out" || die "The tag write failed for another reason."
  echo "Tag write: refused by AWS (UnauthorizedOperation)"
  if out="$(as_watch ssm send-command --instance-ids "$id" --document-name AWS-RunShellScript --parameters '{"commands":["true"]}' 2>&1)"; then die "AWS allowed a command. The role is not read-only."; fi
  grep -q 'AccessDenied' <<<"$out" || die "The command failed for another reason."
  echo "Command to the server: refused by AWS (AccessDeniedException)"
}

cmd_down() {
  check_account
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK"
  aws cloudformation delete-stack --stack-name "$ROLE_STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$ROLE_STACK"
  echo "Servers left: $(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=instance-state-name,Values=pending,running,stopping,stopped" --query 'length(Reservations[])' --output text)"
}

case "${1:-}" in
  up) cmd_up ;;
  scan) cmd_scan ;;
  prove) cmd_prove ;;
  down) cmd_down ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
