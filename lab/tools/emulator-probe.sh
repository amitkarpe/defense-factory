#!/bin/bash
# Fidelity probe (Goal 21, Issue #127, M3): calls every AWS operation that the bridge uses ONCE against the local emulator and says what came back.
# Needs an emulator up (emulator.sh up). Read-and-plant only on the emulator's own fake account. Output: one line per operation.
#   ok      the call worked
#   501     the emulator does not implement it (HTTP 501 / NotImplemented)
#   error   another error (the code is printed): the emulator differs from AWS or the planted state was not enough
# An emulator answer is never a source for "safe", "no action" or "not ours", and never lab proof.
set -uo pipefail
TOOLS="$(cd "$(dirname "$0")" && pwd)"
lines="$("$TOOLS/emulator.sh" env)" || exit 1
real="${DF_REAL_AWS:-$(sh -c 'command -v aws')}"
envargs=(HOME=/nonexistent PATH=/usr/bin:/bin AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_PAGER=)
while IFS= read -r l; do case "$l" in AWS_PAGER=*|"") ;; *) envargs+=("$l") ;; esac; done <<< "$lines"
a() { env -i "${envargs[@]}" "$real" "$@" --output json --no-cli-pager 2>&1; }
verdict() { # name, rc, text
  local name="$1" rc="$2" text="$3"
  if [ "$rc" = 0 ]; then echo "ok      $name"
  elif echo "$text" | grep -qiE "NotImplemented|501|not implemented|UnknownOperation"; then echo "501     $name"
  else echo "error   $name: $(echo "$text" | grep -oE '\(([A-Za-z.]+)\)' | head -1 | tr -d '()')"
  fi
}
probe() { local name="$1"; shift; local out; out="$(a "$@")"; verdict "$name" $? "$out"; LAST="$out"; }

B="probe-s3-$$"
probe "s3api create-bucket" s3api create-bucket --bucket "$B"
probe "s3api get-public-access-block (new bucket)" s3api get-public-access-block --bucket "$B"; echo "        new bucket starts with: $(echo "$LAST" | tr -d ' \n' | cut -c1-120)"
probe "s3api put-bucket-tagging" s3api put-bucket-tagging --bucket "$B" --tagging 'TagSet=[{Key=project,Value=defense-factory},{Key=Lab,Value=main}]'
probe "s3api get-bucket-tagging" s3api get-bucket-tagging --bucket "$B" --query 'length(TagSet[?Key==`project`])'
probe "s3api delete-public-access-block" s3api delete-public-access-block --bucket "$B"
probe "s3api get-public-access-block (none set)" s3api get-public-access-block --bucket "$B"; echo "        none set answers: $(echo "$LAST" | grep -oE 'NoSuch[A-Za-z]+' | head -1)"
probe "s3api put-public-access-block" s3api put-public-access-block --bucket "$B" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
probe "s3api get-public-access-block (set)" s3api get-public-access-block --bucket "$B" --query PublicAccessBlockConfiguration
probe "s3api get-bucket-versioning (off)" s3api get-bucket-versioning --bucket "$B" --query Status; echo "        off answers: $(echo "$LAST" | tr -d ' \n')"
probe "s3api put-bucket-versioning" s3api put-bucket-versioning --bucket "$B" --versioning-configuration Status=Enabled
probe "s3api get-bucket-versioning (on)" s3api get-bucket-versioning --bucket "$B" --query Status
probe "s3api get-bucket-policy (none)" s3api get-bucket-policy --bucket "$B"; echo "        none answers: $(echo "$LAST" | grep -oE 'NoSuch[A-Za-z]+' | head -1)"
POL='{"Version":"2012-10-17","Statement":[{"Sid":"DenyInsecureTransport","Effect":"Deny","Principal":"*","Action":"s3:*","Resource":["arn:aws:s3:::'$B'","arn:aws:s3:::'$B'/*"],"Condition":{"Bool":{"aws:SecureTransport":"false"}}}]}'
probe "s3api put-bucket-policy (Deny *, Block Public Access on)" s3api put-bucket-policy --bucket "$B" --policy "$POL"
probe "s3api delete-public-access-block" s3api delete-public-access-block --bucket "$B"
probe "s3api put-bucket-policy (Deny *, Block Public Access off)" s3api put-bucket-policy --bucket "$B" --policy "$POL"
probe "s3api get-bucket-policy" s3api get-bucket-policy --bucket "$B" --query Policy
probe "s3api list-buckets" s3api list-buckets --query 'length(Buckets)'
a s3api delete-bucket-policy --bucket "$B" >/dev/null; probe "s3api delete-bucket" s3api delete-bucket --bucket "$B"
probe "s3api list-buckets (after delete)" s3api list-buckets --query 'length(Buckets)'; echo "        buckets left: $(echo "$LAST" | tr -d ' \n')"

echo "--- sts, EC2, CloudFormation (the bridge's own calls; ids are the emulator's)"
probe "sts get-caller-identity" sts get-caller-identity --query Account
probe "ec2 describe-volumes" ec2 describe-volumes --query 'Volumes[].VolumeId'
probe "ec2 describe-snapshots --owner-ids self" ec2 describe-snapshots --owner-ids self
probe "ec2 describe-instances" ec2 describe-instances --filters Name=instance-state-name,Values=running,stopped
probe "ec2 describe-addresses" ec2 describe-addresses
probe "ec2 describe-images --owners self" ec2 describe-images --owners self
probe "ec2 create-volume" ec2 create-volume --availability-zone us-east-1a --size 1; VOL="$(echo "$LAST" | grep -oE 'vol-[0-9a-f]+' | head -1)"
probe "ec2 create-tags" ec2 create-tags --resources "$VOL" --tags 'Key=project,Value=defense-factory'
probe "ec2 create-snapshot" ec2 create-snapshot --volume-id "$VOL" --description probe; SNAP="$(echo "$LAST" | grep -oE 'snap-[0-9a-f]+' | head -1)"
probe "ec2 delete-snapshot" ec2 delete-snapshot --snapshot-id "$SNAP"
probe "ec2 delete-volume" ec2 delete-volume --volume-id "$VOL"
probe "ec2 create-security-group" ec2 create-security-group --group-name probe-sg-$$ --description probe; SG="$(echo "$LAST" | grep -oE 'sg-[0-9a-f]+' | head -1)"
probe "ec2 authorize-security-group-ingress" ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr 0.0.0.0/0
probe "ec2 describe-security-group-rules" ec2 describe-security-group-rules --filters "Name=group-id,Values=$SG" --query 'SecurityGroupRules[?!IsEgress && CidrIpv4==`0.0.0.0/0`].SecurityGroupRuleId'; RULE="$(echo "$LAST" | grep -oE 'sgr-[0-9a-f]+' | head -1)"
probe "ec2 revoke-security-group-ingress" ec2 revoke-security-group-ingress --group-id "$SG" --security-group-rule-ids "$RULE"
a ec2 delete-security-group --group-id "$SG" >/dev/null
AMI="$(a ec2 describe-images --owners amazon --query 'Images[0].ImageId' | tr -d '"\n ')"
probe "ec2 describe-images --image-ids (the emulator's own image)" ec2 describe-images --image-ids "$AMI" --include-deprecated --query 'Images[0].Name'
probe "ec2 run-instances" ec2 run-instances --image-id "$AMI" --instance-type t3.micro --query 'Instances[0].InstanceId'; INST="$(echo "$LAST" | tr -d '"\n ')"
probe "ec2 monitor-instances" ec2 monitor-instances --instance-ids "$INST" --query 'InstanceMonitorings[0].Monitoring.State'; echo "        monitor answers: $(echo "$LAST" | tr -d ' \n')"
probe "ec2 describe-instances (monitoring state)" ec2 describe-instances --instance-ids "$INST" --query 'Reservations[0].Instances[0].Monitoring.State'; echo "        state right after: $(echo "$LAST" | tr -d ' \n')"
probe "ec2 create-image" ec2 create-image --instance-id "$INST" --name probe-img
probe "ec2 terminate-instances" ec2 terminate-instances --instance-ids "$INST"
probe "ec2 monitor-instances (no such instance)" ec2 monitor-instances --instance-ids i-00000000000000000
probe "ec2 deregister-image (no such image)" ec2 deregister-image --image-id ami-00000000000000000
probe "ssm describe-instance-information" ssm describe-instance-information --query 'length(InstanceInformationList)'
probe "ssm send-command" ssm send-command --document-name AWS-RunShellScript --instance-ids "$INST" --parameters commands=true
T='{"Resources":{"B":{"Type":"AWS::S3::Bucket"}}}'
probe "cloudformation create-stack" cloudformation create-stack --stack-name probe-st-$$ --template-body "$T" --tags Key=project,Value=defense-factory
probe "cloudformation describe-stacks (tags, status)" cloudformation describe-stacks --stack-name probe-st-$$ --query 'Stacks[0].[StackStatus,length(Tags)]'
probe "cloudformation update-termination-protection" cloudformation update-termination-protection --stack-name probe-st-$$ --enable-termination-protection
probe "cloudformation describe-stacks (protection)" cloudformation describe-stacks --stack-name probe-st-$$ --query 'Stacks[0].EnableTerminationProtection'; echo "        protection reads: $(echo "$LAST" | tr -d ' \n')"
probe "cloudformation update-stack --use-previous-template (no change)" cloudformation update-stack --stack-name probe-st-$$ --use-previous-template
probe "cloudformation describe-stack-resource" cloudformation describe-stack-resource --stack-name probe-st-$$ --logical-resource-id B --query 'StackResourceDetail.PhysicalResourceId'
probe "cloudformation delete-stack (protected)" cloudformation delete-stack --stack-name probe-st-$$
a cloudformation update-termination-protection --stack-name probe-st-$$ --no-enable-termination-protection >/dev/null
probe "cloudformation delete-stack" cloudformation delete-stack --stack-name probe-st-$$
probe "cloudformation update-termination-protection (no such stack)" cloudformation update-termination-protection --stack-name probe-none --enable-termination-protection
