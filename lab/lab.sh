#!/bin/bash
# Defense Factory lab servers: show, up, status, down.
# Free lab account only (profile lab; the paid amit account is no longer used, Issue #157). Everything this script creates lives in one CloudFormation stack.
#
#   lab/lab.sh show     Read-only. Prints exactly what "up" would create.
#   lab/lab.sh up       Creates the stack: two servers and the fixed commands the page may run.
#   lab/lab.sh update   Applies a changed template to the running stack. Servers are not replaced.
#   lab/lab.sh servers 4|6|8   For a fix in batches: adds servers (c and d, then e and f, then g and h). "servers 2" deletes them again. More servers are checked against the account's vCPU quota first.
#   lab/lab.sh status   Read-only. Shows the stack and its servers.
#   lab/lab.sh down     Deletes the stack and everything in it, and the monthly images that this project made.
#   lab/lab.sh images   Read-only. Counts the monthly images and snapshots that this project made.
#   lab/lab.sh fault a 'sudo*'      For the failure test: the next update of these packages fails on server a.
#   lab/lab.sh fault b unhealthy    For the health-check test: after the next package change on server b one service fails, also after a restart.
#   lab/lab.sh fault c gone sudo    For the snapshot test: after the next update of sudo on server c, its earlier version cannot be installed again.
#   lab/lab.sh fault a clear        Removes every planted fault again.
#   lab/lab.sh rule-fault open      For the rule-check test: one inbound rule on this stack's security group that reaches nothing.
#   lab/lab.sh rule-fault clear     Removes that again.
#   lab/lab.sh net-rule open        For the network-protection test (Goal X): server b gets a second security group with one inbound rule, ssh from 192.0.2.0/24 (a range for examples: nothing is there). Server a keeps no inbound rule.
#   lab/lab.sh net-rule clear       Puts server b back and deletes that group.
#   lab/lab.sh leftovers plant      For the tidy-up test: one small disk that no server uses, and one snapshot of it.
#   lab/lab.sh leftovers clear      Deletes those again.
#   lab/lab.sh buckets plant        For the S3 test (Goal 16): two small sample buckets of this lab. They hold no object and are not public. One lacks Block Public
#                                   Access, a TLS-only rule and versioning; the other lacks versioning only.
#   lab/lab.sh buckets clear        Deletes those again (only buckets with this project's tag and this lab's Lab tag), and reads back.
#   lab/lab.sh containers plant    For the container images test (Goal 12): one ECR repo of this lab with two tiny sample images (an old base and the newest base), made with plain docker.
#   lab/lab.sh containers clear    Deletes that repo again (only a repo with this project's tag and this lab's Lab tag), and reads back.
#   lab/lab.sh functions plant     For the Lambda test (Goal 13): this lab's execution role (a small stack) and two sample functions: one on python3.8, one on python3.13 with urllib3 1.26.4 inside.
#   lab/lab.sh functions clear     Deletes those again (only functions with this project's tag and this lab's Lab tag), and reads back.
#   lab/lab.sh janitor  Deletes the lab stacks of this project whose TTL is over (any lab), and what each one left. Reads back.
#   lab/lab.sh project setup   For Goal 23 (cost per project): activates the cost allocation tag "project", makes the resource group and the budget of this
#                              project (the budget only tracks, it sends no alert; none of them costs anything), and asks for this month's tag data. Safe to run again.
#   lab/lab.sh project show    Read-only. This month's cost by the "project" tag, the budget so far, and the resource group's size.
#   lab/lab.sh project list    Read-only. Every resource this project owns (the tag project=defense-factory), one per line: what "down" and a clean-up must cover.
#   lab/lab.sh base up|down|status   Issue #157: the role and instance profile that let Systems Manager reach the servers (lab/base.yaml). Made once; "down" removes it again.
#   lab/lab.sh signin up|status|down   Goal 28 (Issue #166): the user pool (Amazon Cognito, lab/signin.yaml) that lets people sign in to the page with an e-mail and a password.
#                              "up" also writes the pool's client id to ~/.config/defense-factory/cognito.json (outside Git). A person can also sign up and reset a password by mail code.
#   lab/lab.sh signin add <e-mail>   Makes one user. The password is read from the environment variable DF_SIGNIN_PASSWORD (12+ characters) and is never printed.
#   lab/lab.sh signin remove <e-mail>   Deletes that user again.
#   lab/lab.sh imagebuilder up|run|status|down   Goal 33 (Issue #171, M4): the monthly image made by EC2 Image Builder (lab/imagebuilder.yaml): patch, restart, test, then the image.
#                              "up" makes the small pipeline (needs this lab's stack, so its lock is held); "run" builds one image and waits (about 20 to 30 minutes); the page lists the
#                              image and can replace or roll back any server with it. "down" deletes the image, the pipeline and everything in it, and reads back 0. "lab down" does it too.
#   lab/lab.sh ssm-check   After "up": one real call to each package document with a full-size name list, to see that the SSM agent runs it (no package is installed, updated or removed; the only change is the last-used marker file).
#   lab/lab.sh unlock   Frees this lab's lock after a run that stopped half-way (the stack is already gone).
#
# One stack per worker (Goal 19): DF_LAB_NAME (default worker1, see lab/labs.json) picks the lab. Its stack is
# defense-factory-lab-<name>, its servers <stack>-a … -h (two to eight), and every query and delete here keeps to that stack and the tag Lab=<name>.
# Authority for these commands is in POLICY.md.
set -euo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""

HERE="$(cd "$(dirname "$0")" && pwd)"
# The names of this lab: LAB, STACK, the ports, the fixed commands, MAX_STACKS, TTL_HOURS. Checked by the tool; nothing else is read.
LAB_NAMES="$(node "$HERE/tools/lab-name.ts" shell)" || exit 1
eval "$LAB_NAMES"
OWNER="${DF_LAB_OWNER:-$LAB}"
TTL_HOURS="${DF_LAB_TTL_HOURS:-$TTL_HOURS}"
[[ "$TTL_HOURS" =~ ^[1-9][0-9]?$ ]] || { echo "STOP: DF_LAB_TTL_HOURS must be 1 to 99 hours." >&2; exit 1; }
# "default" = the default network of the account (the free lab account has one). Any other value is the Name tag of a VPC.
VPC_NAME="${DF_LAB_VPC_NAME:-default}"
SUBNET_NAME="${DF_LAB_SUBNET_NAME:-public}"
# Made by "lab/lab.sh base up" (lab/base.yaml): a role that lets Systems Manager reach the servers.
INSTANCE_PROFILE="${DF_LAB_INSTANCE_PROFILE:-defense-factory-lab-ssm}"
BASE_STACK="defense-factory-base"
IMAGE_NAME="${DF_LAB_IMAGE_NAME:-al2023-ami-2023.7.20250512.0-kernel-6.1-x86_64}"
IDLE_MINUTES="${DF_LAB_IDLE_MINUTES:-60}"
MAX_MINUTES="${DF_LAB_MAX_MINUTES:-240}"
# The expected account number lives outside Git, in this file, on the owner's Mac.
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
EVIDENCE_DIR="${DF_LAB_EVIDENCE_DIR:-$HOME/.AGENTS-temp/defense-factory/lab/$LAB}"
# One lock per lab (Goal 19), not one for the whole account: two workers with two names never wait for each other.
LOCK_DIR="${DF_LAB_LOCK_DIR:-$HOME/.AGENTS-temp/defense-factory/locks}"
LOCK="$LOCK_DIR/$LAB.lock"

die() { echo "STOP: $*" >&2; exit 1; }

# The server type: read from servers.yaml (the default of its InstanceType parameter), the one place that names it. Never typed again here.
SERVER_TYPE="$(sed -n 's/^  InstanceType: .*Default: \([a-z0-9.]*\).*/\1/p' "$HERE/servers.yaml")"
[[ "$SERVER_TYPE" =~ ^[a-z0-9]+\.[a-z0-9]+$ ]] || die "Could not read the server type from servers.yaml (InstanceType, Default)."

# Refuse to run anywhere except the one lab account (the free one, profile lab) and Region.
check_account() {
  [ "$AWS_REGION" = "ap-southeast-1" ] || die "Region must be ap-southeast-1."
  [ -r "$ACCOUNT_FILE" ] || die "No expected account on file ($ACCOUNT_FILE). Nothing was run."
  local expected actual
  expected="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  actual="$(aws sts get-caller-identity --query Account --output text)" || die "Could not read the AWS identity."
  [ "$actual" = "$expected" ] || die "This is not the lab account on file. Nothing was run."
}

resolve() {
  if [ "$VPC_NAME" = "default" ]; then
    VPC_ID="$(aws ec2 describe-vpcs --filters "Name=is-default,Values=true" --query 'Vpcs[0].VpcId' --output text)"
    [ "$VPC_ID" != "None" ] || die "This account has no default network."
    # The first subnet (by Availability Zone) that gives servers an address on start.
    # Only an Availability Zone that offers the server type ($SERVER_TYPE, what servers.yaml uses by default) counts.
    local azs; azs="$(aws ec2 describe-instance-type-offerings --location-type availability-zone --filters "Name=instance-type,Values=$SERVER_TYPE" --query 'InstanceTypeOfferings[].Location' --output text | tr '\t' ',')"
    [ -n "$azs" ] || die "No Availability Zone offers $SERVER_TYPE here."
    SUBNET_ID="$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC_ID" "Name=map-public-ip-on-launch,Values=true" "Name=availability-zone,Values=$azs" --query 'sort_by(Subnets,&AvailabilityZone)[0].SubnetId' --output text)"
    [ "$SUBNET_ID" != "None" ] || die "The default network has no public subnet in an Availability Zone that offers $SERVER_TYPE."
  else
    VPC_ID="$(aws ec2 describe-vpcs --filters "Name=tag:Name,Values=$VPC_NAME" --query 'Vpcs[0].VpcId' --output text)"
    [ "$VPC_ID" != "None" ] || die "Network '$VPC_NAME' not found."
    SUBNET_ID="$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC_ID" "Name=tag:Name,Values=$SUBNET_NAME" --query 'Subnets[0].SubnetId' --output text)"
    [ "$SUBNET_ID" != "None" ] || die "Subnet '$SUBNET_NAME' not found."
  fi
  IMAGE_ID="$(aws ec2 describe-images --owners amazon --include-deprecated --filters "Name=name,Values=$IMAGE_NAME" --query 'Images[0].ImageId' --output text)"
  [ "$IMAGE_ID" != "None" ] || die "Image '$IMAGE_NAME' not found."
  aws iam get-instance-profile --instance-profile-name "$INSTANCE_PROFILE" --query 'InstanceProfile.InstanceProfileName' --output text >/dev/null \
    || die "Instance profile '$INSTANCE_PROFILE' not found. Run: lab/lab.sh base up"
}

stack_status() {
  aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo "NONE"
}

record() { mkdir -p "$EVIDENCE_DIR"; echo "$(date -u +%FT%TZ) $*" >> "$EVIDENCE_DIR/record.log"; }

# Every stack of the account with its status and tags, as the lab-name tool reads them. Read-only.
all_stacks() { aws cloudformation describe-stacks --query 'Stacks[].{name:StackName,status:StackStatus,tags:Tags}' --output json; }

# The lock of this lab. Taken by "up" (atomic: noclobber), freed by "down" and "unlock". It holds who and when.
take_lock() {
  mkdir -p "$LOCK_DIR"
  if ! (set -o noclobber; echo "$OWNER $(TZ=Asia/Singapore date '+%F %H:%M') SGT stack $STACK" > "$LOCK") 2>/dev/null; then
    die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null). Another run uses this name. Pick another DF_LAB_NAME, or 'unlock' after a run that stopped."
  fi
}
free_lock() { rm -f "$LOCK"; }

cmd_show() {
  check_account; resolve
  cat <<TXT
Would create, in the personal lab ($AWS_REGION), one stack named $STACK (lab $LAB, owner $OWNER, TTL $TTL_HOURS hours):
  2 servers   $SERVER_TYPE, 8 GiB disk, image $IMAGE_NAME ("lab/lab.sh servers 4|6|8" adds more, for a fix in batches)
              no inbound access, no SSH key, Systems Manager only
              each deletes itself after $IDLE_MINUTES idle minutes or at $MAX_MINUTES minutes old
  1 security group with no inbound rules
  1 launch template (no cost)
  1 weekly patch scan (scan only, no cost)
  6 fixed Systems Manager commands (no cost), named $STACK-…: update named packages, check named packages, undo one update, scan again now, health check, scan with Trivy (open source)
Page and bridge of this lab: ports $PAGE_PORT and $BRIDGE_PORT. Lab stacks in the account: $(all_stacks | node "$HERE/tools/lab-name.ts" count) of $MAX_STACKS.
Network: $([ "$VPC_NAME" = default ] && echo 'the default network, first public subnet' || echo "'$VPC_NAME' / subnet '$SUBNET_NAME'"). Instance profile: $INSTANCE_PROFILE (made once by 'lab/lab.sh base up'; no IAM change here).
Current stack state: $(stack_status)
Nothing was created.
TXT
}

cmd_up() {
  check_account; resolve
  local status; status="$(stack_status)"
  [ "$status" = "NONE" ] || die "Stack $STACK already exists ($status). Run 'status', or 'down' first."
  # At most MAX_STACKS lab stacks in the account (Goal 19). A 5th is refused before anything is made.
  local may; may="$(all_stacks | node "$HERE/tools/lab-name.ts" may-create)" || die "$may"
  take_lock
  # Until the stack is complete, any stop frees the lock again: a failed stack deletes itself, so nothing is left to hold.
  trap free_lock EXIT
  local created ttl lab_ttl ttl_minutes
  created="$(date -u +%F)"
  ttl="$(date -u -v+"${MAX_MINUTES}"M +%FT%TZ 2>/dev/null || date -u -d "+${MAX_MINUTES} minutes" +%FT%TZ)"
  # The stack's own end (Goal 19): after it, the janitor of any lab may delete the stack. It is TTL_HOURS, or the servers'
  # own end (MAX_MINUTES) when that is later, so a janitor never deletes servers that may still be in use.
  ttl_minutes=$(( TTL_HOURS * 60 > MAX_MINUTES ? TTL_HOURS * 60 : MAX_MINUTES ))
  lab_ttl="$(date -u -v+"${ttl_minutes}"M +%FT%TZ 2>/dev/null || date -u -d "+${ttl_minutes} minutes" +%FT%TZ)"
  aws cloudformation create-stack --stack-name "$STACK" \
    --template-body "file://$HERE/servers.yaml" \
    --parameters "ParameterKey=VpcId,ParameterValue=$VPC_ID" "ParameterKey=SubnetId,ParameterValue=$SUBNET_ID" \
      "ParameterKey=ImageId,ParameterValue=$IMAGE_ID" "ParameterKey=InstanceProfile,ParameterValue=$INSTANCE_PROFILE" \
      "ParameterKey=IdleMinutes,ParameterValue=$IDLE_MINUTES" "ParameterKey=MaxMinutes,ParameterValue=$MAX_MINUTES" \
      "ParameterKey=Created,ParameterValue=$created" "ParameterKey=Ttl,ParameterValue=$ttl" \
    --tags Key=owner,Value=amit Key=project,Value=defense-factory Key=environment,Value=lab \
      Key=purpose,Value=phase1-patch-demo Key=phase,Value=1 Key=version,Value=1 \
      Key=created,Value="$created" Key=ttl,Value="$ttl" Key=cleanup,Value=delete \
      Key=Owner,Value="$OWNER" Key=Lab,Value="$LAB" Key=TTL,Value="$lab_ttl" Key=Name,Value="$STACK" \
    --on-failure DELETE --query StackId --output text > /dev/null || die "The stack was not created."
  # Said first: e2e.sh owns the stack from this line on, so nothing that can fail (the record below) may come before it.
  echo "Creating $STACK. Waiting until it is ready..."
  record "up requested: stack $STACK, lab $LAB, owner $OWNER, TTL $lab_ttl, servers end by $ttl"
  aws cloudformation wait stack-create-complete --stack-name "$STACK"
  trap - EXIT
  record "up complete: $(aws cloudformation describe-stack-resources --stack-name "$STACK" --query 'StackResources[].[ResourceType,PhysicalResourceId]' --output text | tr '\n' ';')"
  cmd_status
}

cmd_update() {
  check_account
  [ "$(stack_status)" != "NONE" ] || die "Stack $STACK does not exist. Run 'up'."
  local out servers="ParameterKey=Servers,UsePreviousValue=true" keys l images=()
  [ -z "${SERVERS:-}" ] || servers="ParameterKey=Servers,ParameterValue=$SERVERS"
  # Goal 33 M4: the image settings of servers c to h exist only in a stack made with the newer template. A setting the stack has keeps its value;
  # one it does not have yet starts at its default (the base image). A value is never reset.
  keys=" $(aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Parameters[].ParameterKey' --output text | tr -s '[:space:]' ' ') "
  for l in C D E F G H; do case "$keys" in *" Image$l "*) images+=("ParameterKey=Image$l,UsePreviousValue=true") ;; esac; done
  # A fleet of 4 or more made with the older template has servers c to h with no image setting. The new template gives each of them one, and
  # CloudFormation replaces such a server. That is refused here, so no server is replaced by surprise. (Shrinking to 2 is fine: c to h go anyway.)
  local cur; cur="$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='Servers']|[0].ParameterValue" --output text)"
  case "$keys" in
    *" ImageC "*) ;;
    *) if [[ "$cur" =~ ^[0-9]+$ ]] && [ "$cur" -gt 2 ] && [ "${SERVERS:-$cur}" -gt 2 ]; then
         die "Stack $STACK has $cur servers and was made with an older template: updating would replace servers c to h. Run 'servers 2' first (or 'down' and 'up'), then update. Nothing was changed."
       fi ;;
  esac
  if ! out="$(aws cloudformation update-stack --stack-name "$STACK" --template-body "file://$HERE/servers.yaml" \
    --parameters ParameterKey=VpcId,UsePreviousValue=true ParameterKey=SubnetId,UsePreviousValue=true \
      ParameterKey=ImageId,UsePreviousValue=true ParameterKey=InstanceProfile,UsePreviousValue=true \
      ParameterKey=ImageA,UsePreviousValue=true ParameterKey=ImageB,UsePreviousValue=true "${images[@]+"${images[@]}"}" "$servers" \
      ParameterKey=InstanceType,UsePreviousValue=true ParameterKey=IdleMinutes,UsePreviousValue=true \
      ParameterKey=MaxMinutes,UsePreviousValue=true ParameterKey=Created,UsePreviousValue=true \
      ParameterKey=Ttl,UsePreviousValue=true --query StackId --output text 2>&1)"; then
    case "$out" in *"No updates are to be performed"*) echo "Stack $STACK is already up to date."; return 0 ;; *) die "$out" ;; esac
  fi
  record "update requested: stack $STACK"
  echo "Updating $STACK. Waiting until it is ready..."
  aws cloudformation wait stack-update-complete --stack-name "$STACK"
  record "update complete: stack $STACK"
  cmd_status
}

# Goal 33: a fleet of 4, 6 or 8 servers. All labs share the account's vCPU quota (every server has 2 vCPUs), so the quota and the vCPUs in use are read first.
# Making the fleet smaller is always allowed.
cmd_servers() {
  local want="$1" cur mine quota cpus room
  check_account
  [ "$(stack_status)" != "NONE" ] || die "Stack $STACK does not exist. Run 'up'."
  # Bigger or smaller is decided by the size the stack is set to, not by how many servers run now (a server deletes itself when idle).
  cur="$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='Servers']|[0].ParameterValue" --output text)" || die "Could not read the fleet size of $STACK. Nothing was changed."
  [[ "$cur" =~ ^[0-9]+$ ]] || die "The fleet size of $STACK is not a number ('$cur'). Nothing was changed."
  if [ "$want" -gt "$cur" ]; then
    mine="$(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" Name=instance-state-name,Values=pending,running \
      --query 'length(Reservations[].Instances[])' --output text)" || die "Could not count the servers of $STACK. Nothing was changed."
    [[ "$mine" =~ ^[0-9]+$ ]] || die "The number of servers of $STACK is not a number ('$mine'). Nothing was changed."
    quota="$(aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A --query Quota.Value --output text)" || die "Could not read the vCPU quota. Nothing was changed."
    quota="${quota%.*}"
    # Only what this quota (L-1216C47A) counts: On-Demand (not Spot) instances of the Standard families A, C, D, H, I, M, R, T and Z (not mac, inf, dl, hpc or trn). Codex on PR 192.
    cpus="$(aws ec2 describe-instances --filters Name=instance-state-name,Values=pending,running \
      --query 'Reservations[].Instances[]|[?InstanceLifecycle!=`"spot"` && (starts_with(InstanceType, `"a"`) || starts_with(InstanceType, `"c"`) || starts_with(InstanceType, `"d"`) || starts_with(InstanceType, `"h"`) || starts_with(InstanceType, `"i"`) || starts_with(InstanceType, `"m"`) || starts_with(InstanceType, `"r"`) || starts_with(InstanceType, `"t"`) || starts_with(InstanceType, `"z"`)) && !starts_with(InstanceType, `"mac"`) && !starts_with(InstanceType, `"inf"`) && !starts_with(InstanceType, `"dl"`) && !starts_with(InstanceType, `"hpc"`) && !starts_with(InstanceType, `"trn"`)].CpuOptions.[CoreCount,ThreadsPerCore]' --output json)" || die "Could not read the vCPUs in use. Nothing was changed."
    room="$(node "$HERE/tools/lab-name.ts" fleet-room "$want" "$mine" "$quota" <<< "$cpus")" || die "$room"
  fi
  SERVERS="$want" cmd_update
}

cmd_status() {
  check_account
  local status; status="$(stack_status)"
  echo "Stack $STACK: $status"
  [ "$status" != "NONE" ] || return 0
  aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" \
    --query 'Reservations[].Instances[].{Name:Tags[?Key==`Name`]|[0].Value,State:State.Name,Launched:LaunchTime}' --output table
}

# EC2 Image Builder (Goal 33 M4): one pipeline stack per lab, defense-factory-ib-<lab>, outside the lab stack (so it never counts as a lab stack) and tagged with the lab.
# The images it makes are named defense-factory-image-ib-... and tagged like the page's own images (purpose=monthly-image, Lab=<lab>).
ib_stack() { echo "defense-factory-ib-$LAB"; }
ib_state() { aws cloudformation describe-stacks --stack-name "$(ib_stack)" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE; }
# The image versions Image Builder holds for this lab's recipe (the recipe is named after the stack).
ib_builds() {
  local v
  for v in $(aws imagebuilder list-images --owner Self --filters "name=name,values=$(ib_stack)" --query 'imageVersionList[].arn' --output text); do
    aws imagebuilder list-image-build-versions --image-version-arn "$v" --query 'imageSummaryList[].arn' --output text
  done
}
# Deletes what Image Builder made for this lab (its image records, the images and their snapshots), then the pipeline stack and its log groups, and reads back.
# Only an image with this project's tags and this lab's Lab tag is deregistered, and only its own snapshots are deleted. Safe to run when nothing is there.
ib_clear() {
  local build ami snaps snap group left
  for build in $(ib_builds); do
    ami="$(aws imagebuilder get-image --image-build-version-arn "$build" --query 'image.outputResources.amis[0].image' --output text)"
    snaps=""
    if [[ "$ami" =~ ^ami-[0-9a-f]{8,17}$ ]]; then
      # By image-id filter, so an image that is gone already gives an empty list, not an error (a second run after a failed one). --include-disabled: a disabled image is still registered.
      snaps="$(aws ec2 describe-images --owners self --include-disabled --filters "${IMAGE_FILTERS[@]}" "Name=image-id,Values=$ami" --query 'Images[].BlockDeviceMappings[].Ebs.SnapshotId' --output text)"
    fi
    if [ -n "$snaps" ]; then
      # Image Builder tags the image only, not its snapshots. They get this lab's tags first, so a run that stops half way leaves
      # snapshots that the next run (and delete_snapshots below) finds by tag. The build record is deleted last, after the image and snapshots are gone.
      for snap in $snaps; do aws ec2 create-tags --resources "$snap" --tags Key=project,Value=defense-factory Key=Lab,Value="$LAB" Key=purpose,Value=monthly-image; done
      aws ec2 deregister-image --image-id "$ami" > /dev/null; record "image deregistered: $ami"
      sleep 5
      for snap in $snaps; do
        aws ec2 delete-snapshot --snapshot-id "$snap" || { sleep 10; aws ec2 delete-snapshot --snapshot-id "$snap"; }
        record "snapshot deleted: $snap"
      done
    fi
    aws imagebuilder delete-image --image-build-version-arn "$build" > /dev/null
    record "image builder image deleted: $build"
  done
  delete_orphan_snapshots
  if [ "$(ib_state)" != "NONE" ]; then
    aws cloudformation delete-stack --stack-name "$(ib_stack)"
    record "image builder stack delete requested: $(ib_stack)"
    aws cloudformation wait stack-delete-complete --stack-name "$(ib_stack)"
  fi
  for group in $(aws logs describe-log-groups --log-group-name-prefix "/aws/imagebuilder/$(ib_stack)" --query 'logGroups[].logGroupName' --output text); do
    aws logs delete-log-group --log-group-name "$group"
  done
  left="$(aws imagebuilder list-images --owner Self --filters "name=name,values=$(ib_stack)" --query 'length(imageVersionList)' --output text)"
  echo "Image Builder of lab $LAB: stack $(ib_state), image records left: $left, images left: $(aws ec2 describe-images --owners self --include-disabled --filters "${IMAGE_FILTERS[@]}" "Name=name,Values=defense-factory-image-ib-*" --query "length(Images${PICK})" --output text)"
}

cmd_imagebuilder() {
  case "${1:-}" in up|run|status|down) ;; *) die "Usage: lab/lab.sh imagebuilder <up|run|status|down>" ;; esac
  check_account
  local st arn out state ami started
  st="$(ib_state)"
  case "$1" in
    status) echo "Image Builder stack $(ib_stack): $st. Image records: $(ib_builds | grep -c . || true)" ;;
    up)
      [ "$st" = "NONE" ] || { echo "Image Builder stack $(ib_stack): $st."; return 0; }
      # The lab's stack comes first: it holds this lab's lock and its end time. Nothing here outlives it ("lab down" clears this too).
      case "$(stack_status)" in CREATE_COMPLETE|UPDATE_COMPLETE) ;; *) die "The lab stack $STACK is not there or not at rest. Run 'up' first (it takes this lab's lock)." ;; esac
      resolve
      local created ttl
      created="$(date -u +%F)"; ttl="$(date -u -v+"${TTL_HOURS}"H +%FT%TZ 2>/dev/null || date -u -d "+${TTL_HOURS} hours" +%FT%TZ)"
      aws cloudformation create-stack --stack-name "$(ib_stack)" --template-body "file://$HERE/imagebuilder.yaml" --capabilities CAPABILITY_IAM \
        --parameters "ParameterKey=Lab,ParameterValue=$LAB" "ParameterKey=VpcId,ParameterValue=$VPC_ID" "ParameterKey=SubnetId,ParameterValue=$SUBNET_ID" \
          "ParameterKey=Created,ParameterValue=$created" "ParameterKey=Ttl,ParameterValue=$ttl" \
        --tags Key=owner,Value=amit Key=project,Value=defense-factory Key=environment,Value=lab Key=purpose,Value=image-builder \
          Key=created,Value="$created" Key=cleanup,Value=delete \
          Key=Lab,Value="$LAB" Key=TTL,Value="$ttl" Key=Name,Value="$(ib_stack)" \
        --on-failure DELETE --query StackId --output text > /dev/null || die "The Image Builder stack was not created."
      record "image builder up requested: $(ib_stack)"
      aws cloudformation wait stack-create-complete --stack-name "$(ib_stack)" || die "The Image Builder stack did not complete."
      st="$(ib_state)"; [ "$st" = "CREATE_COMPLETE" ] || die "Image Builder stack $(ib_stack) ended as $st."
      echo "Image Builder stack $(ib_stack): $st." ;;
    run)
      [ "$st" = "CREATE_COMPLETE" ] || die "Image Builder stack $(ib_stack) is $st. Run 'imagebuilder up' first."
      arn="$(aws cloudformation describe-stacks --stack-name "$(ib_stack)" --query "Stacks[0].Outputs[?OutputKey=='PipelineArn'].OutputValue" --output text)"
      [[ "$arn" == arn:aws:imagebuilder:* ]] || die "Read-back: the pipeline cannot be read."
      started="$(aws imagebuilder start-image-pipeline-execution --image-pipeline-arn "$arn" --query imageBuildVersionArn --output text)" || die "The build was not started."
      [[ "$started" == arn:aws:imagebuilder:* ]] || die "The build was not started (no build version came back)."
      record "image builder build started: $started"
      echo "Build started: ${started##*/}. It patches, restarts, tests, then makes the image (about 20 to 30 minutes)."
      local last="" end=$(( $(date +%s) + 3600 ))
      while [ "$(date +%s)" -lt "$end" ]; do
        state="$(aws imagebuilder get-image --image-build-version-arn "$started" --query 'image.state.status' --output text)"
        [ "$state" = "$last" ] || { echo "$(TZ=Asia/Singapore date +%H:%M) SGT  $state"; last="$state"; }
        case "$state" in
          AVAILABLE)
            ami="$(aws imagebuilder get-image --image-build-version-arn "$started" --query 'image.outputResources.amis[0].image' --output text)"
            [[ "$ami" =~ ^ami-[0-9a-f]{8,17}$ ]] || die "Read-back: no image came out of the build."
            out="$(aws ec2 describe-images --owners self --include-disabled --image-ids "$ami" --filters "${IMAGE_FILTERS[@]}" --query 'Images[0].[Name,State]' --output text)"
            [ -n "$out" ] && [ "$out" != "None" ] || die "Read-back: the image $ami is not there with this lab's tags."
            record "image builder image available: $ami ($out)"; echo "Image: $out. The page lists it under Images."; return 0 ;;
          FAILED|CANCELLED|DEPRECATED|DELETED)
            record "image builder build ended: $state"
            die "The build ended as $state: $(aws imagebuilder get-image --image-build-version-arn "$started" --query 'image.state.reason' --output text). No image was made." ;;
        esac
        sleep 30
      done
      die "The build is still running after 60 minutes. Look at it in Image Builder. Nothing was deleted." ;;
    down) ib_clear ;;
  esac
}

cmd_down() {
  check_account
  local status; status="$(stack_status)"
  [ "$status" != "NONE" ] || { echo "Stack $STACK does not exist."; ib_clear; net_probe_sweep; delete_images; delete_before_fix; cmd_leftovers clear; cmd_buckets clear; cmd_containers clear; cmd_functions clear; free_lock; return 0; }
  ib_clear
  # A snapshot from before a fix that AWS has not finished must not lose its server or be deleted: its disk would stay "deleting" for about 40 minutes (#469).
  wait_before_fix || echo "A snapshot from before a fix is still pending after the wait: the stack is deleted, the snapshot is left and listed below."
  # A rule fix from the page can turn on termination protection. "down" is the owner's own delete command, so it turns it off first.
  aws cloudformation update-termination-protection --no-enable-termination-protection --stack-name "$STACK" > /dev/null
  aws cloudformation delete-stack --stack-name "$STACK"
  record "down requested: stack $STACK"
  echo "Deleting $STACK. Waiting until it is gone..."
  aws cloudformation wait stack-delete-complete --stack-name "$STACK"
  record "down complete: stack $STACK"
  echo "Stack $STACK: $(stack_status)"
  net_probe_sweep
  delete_images
  delete_before_fix
  cmd_leftovers clear
  cmd_buckets clear
  cmd_containers clear
  cmd_functions clear
  free_lock
}

# The snapshots from before a fix (Goal 17) are not in the stack: the bridge takes one of each server right before its fix,
# and deletes it when no roll-back can use it any more. "down" deletes the ones that are left. Only this project's, by tag.
# With LAB empty (only the janitor, for what the time before Goal 19 left): the project tag, and no Lab tag at all (PICK).
own_filters() { local lab=""; [ -z "$LAB" ] || lab="Name=tag:Lab,Values=$LAB "; echo "Name=tag:project,Values=defense-factory ${lab}Name=tag:purpose,Values=$1"; }
BEFORE_FIX_FILTERS=()
IMAGE_FILTERS=()
LEFTOVER_FILTERS=()
PICK="[]"
# The filters of this lab's own images, snapshots and leftovers: the project tag and Lab=<name>.
set_filters() {
  if [ -n "$LAB" ]; then PICK="[]"; else PICK="[?!(Tags[?Key=='Lab'])]"; fi
  read -r -a BEFORE_FIX_FILTERS <<< "$(own_filters before-fix)"
  read -r -a IMAGE_FILTERS <<< "$(own_filters monthly-image)"
  read -r -a LEFTOVER_FILTERS <<< "$(own_filters tidy-up-test)"
}
set_filters
# Waits (bounded: 40 reads, 10 s apart) until no snapshot from before a fix is "pending". Returns 1 when one still is, or when AWS cannot be read.
# A snapshot that is deleted while pending (or whose server is terminated then) keeps the server's disk "deleting" for about 40 minutes (#469).
wait_before_fix() {
  local n i
  for i in $(seq 1 40); do
    n="$(aws ec2 describe-snapshots --owner-ids self --filters "${BEFORE_FIX_FILTERS[@]}" --query "Snapshots${PICK} | [?State=='pending'] | length(@)" --output text)" || return 1
    [ "$n" = "0" ] && return 0
    [ "$i" != 1 ] || echo "Waiting for $n snapshot(s) from before a fix to finish (one that is pending is not deleted)..."
    sleep 10
  done
  return 1
}
# Deletes the snapshots from before a fix that AWS has finished. One that is still pending after the wait is left (and said): it is deleted by the next "down" or by the cost check.
delete_before_fix() {
  local snap
  wait_before_fix || true
  for snap in $(aws ec2 describe-snapshots --owner-ids self --filters "${BEFORE_FIX_FILTERS[@]}" --query "Snapshots${PICK} | [?State!='pending'].SnapshotId" --output text); do
    aws ec2 delete-snapshot --snapshot-id "$snap" || { sleep 10; aws ec2 delete-snapshot --snapshot-id "$snap"; }
    record "snapshot from before a fix deleted: $snap"
  done
  echo "Snapshots from before a fix: $(aws ec2 describe-snapshots --owner-ids self --filters "${BEFORE_FIX_FILTERS[@]}" --query "length(Snapshots${PICK})" --output text)"
}

# The monthly images (Goal 7) are not in the stack: the page makes them from a patched server.
# Only images and snapshots with this project's tags and this project's kind of name are counted or deleted.

cmd_images() {
  check_account
  echo "Monthly images of this project: $(aws ec2 describe-images --owners self --include-disabled --filters "${IMAGE_FILTERS[@]}" "Name=name,Values=defense-factory-image-*" --query "length(Images${PICK})" --output text)"
  echo "Their snapshots: $(aws ec2 describe-snapshots --owner-ids self --filters "${IMAGE_FILTERS[@]}" --query "length(Snapshots${PICK})" --output text)"
}

# Runs after the stack is gone, so no server can run from these images.
delete_images() {
  local id snap
  for id in $(aws ec2 describe-images --owners self --include-disabled --filters "${IMAGE_FILTERS[@]}" "Name=name,Values=defense-factory-image-*" --query "Images${PICK}.ImageId" --output text); do
    aws ec2 deregister-image --image-id "$id" > /dev/null
    record "image deregistered: $id"
  done
  sleep 5
  delete_snapshots
  cmd_images
}
# Deletes this lab's tagged monthly-image snapshots that no registered image of the account still uses (what a stopped Image Builder clean-up left).
# A disabled image is still registered, so it counts too (--include-disabled). A snapshot of an image that is still there (a page-made one) stays: AWS would refuse it as in use, and "down" deregisters those images first.
delete_orphan_snapshots() {
  local snap used
  used=" $(aws ec2 describe-images --owners self --query 'Images[].BlockDeviceMappings[].Ebs.SnapshotId' --include-disabled --output text | tr -s '[:space:]' ' ') "
  for snap in $(aws ec2 describe-snapshots --owner-ids self --filters "${IMAGE_FILTERS[@]}" --query "Snapshots${PICK}.SnapshotId" --output text); do
    case "$used" in *" $snap "*) continue ;; esac
    aws ec2 delete-snapshot --snapshot-id "$snap" || { sleep 10; aws ec2 delete-snapshot --snapshot-id "$snap"; }
    record "snapshot deleted: $snap"
  done
}
# Deletes this lab's tagged monthly-image snapshots that are left (by tag only).
delete_snapshots() {
  local snap
  for snap in $(aws ec2 describe-snapshots --owner-ids self --filters "${IMAGE_FILTERS[@]}" --query "Snapshots${PICK}.SnapshotId" --output text); do
    aws ec2 delete-snapshot --snapshot-id "$snap" || { sleep 10; aws ec2 delete-snapshot --snapshot-id "$snap"; }
    record "snapshot deleted: $snap"
  done
}

# For the failure test only. It makes the package manager on one lab server refuse the named
# packages, so the next fix for them fails on purpose. It touches only a server of this stack.
cmd_fault() {
  check_account
  local server="$1" pkg="$2" name="${3:-}" id cmd params
  local unit=/etc/systemd/system/df-planted-fault
  case "$server" in a|b|c|d|e|f|g|h) ;; *) die "Usage: lab/lab.sh fault <a-h> <package pattern|unhealthy|gone <package>|clear>" ;; esac
  [[ "$pkg" =~ ^[A-Za-z0-9][A-Za-z0-9._+*-]{0,80}$ ]] || die "Not a package pattern."
  id="$(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=tag:Name,Values=$STACK-$server" \
    Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)"
  [ "$id" != "None" ] || die "Server $STACK-$server is not running."
  local gone=/etc/systemd/system/df-planted-gone bin=/usr/local/sbin/df-planted
  # A planted fault looks at the packages on the server every few seconds, so it also holds after a restart.
  # "unhealthy" is a service that stops with an error after a package change. "gone" is a small job that a timer runs.
  local timer="printf '%s\\n' '[Timer]' 'OnCalendar=*:*:0/5' 'AccuracySec=1s' '[Install]' 'WantedBy=timers.target'"
  local -a cmds=("set -f")
  case "$pkg" in
    clear) # every planted fault goes away
      cmds+=("sed -i '/^excludepkgs=/d' /etc/dnf/dnf.conf"
        "systemctl disable --now df-planted-fault.service df-planted-gone.timer 2>/dev/null || true"
        "rm -f $unit.service $unit.timer $gone.service $gone.timer $bin-fault $bin-gone /etc/df-planted-fault.mark" "systemctl daemon-reload"
        "systemctl reset-failed 'df-planted-*' 2>/dev/null || true" "sync" "echo fault-cleared") ;;
    unhealthy) # The fix itself works. But after the next package change on this server one service fails, also after a restart.
      cmds+=("rpm -qa --last | head -1 > /etc/df-planted-fault.mark"
        "printf '%s\\n' '#!/bin/sh' 'while [ \"\$(rpm -qa --last | head -1)\" = \"\$(cat /etc/df-planted-fault.mark)\" ]; do sleep 3; done' 'exit 1' > $bin-fault" "chmod 755 $bin-fault"
        "printf '%s\\n' '[Unit]' 'Description=Defense Factory planted fault: a service that stops with an error after a package change' '[Service]' 'Type=simple' 'ExecStart=$bin-fault' '[Install]' 'WantedBy=multi-user.target' > $unit.service"
        "systemctl daemon-reload" "systemctl enable --now df-planted-fault.service" "sync" "echo fault-set") ;;
    gone) # After the next change of this package, the version that is installed now cannot be installed again: an undo of its update fails.
      [[ "$name" =~ ^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$ ]] || die "Usage: lab/lab.sh fault <server> gone <package>"
      cmds+=("q='%{NAME}-%{VERSION}-%{RELEASE}'" "v=\$(rpm -q --qf \$q $name)"
        "printf '%s\\n' '#!/bin/sh' \"[ \\\"\\\$(rpm -q --qf \$q $name)\\\" = \\\"\$v\\\" ] || grep -q ^excludepkgs= /etc/dnf/dnf.conf || echo \\\"excludepkgs=\$v*\\\" >> /etc/dnf/dnf.conf\" > $bin-gone" "chmod 755 $bin-gone"
        "printf '%s\\n' '[Unit]' 'Description=Defense Factory planted fault: the earlier version of a package is gone' '[Service]' 'Type=oneshot' 'ExecStart=$bin-gone' > $gone.service"
        "$timer > $gone.timer" "systemctl daemon-reload" "systemctl enable --now df-planted-gone.timer" "sync" "cat $bin-gone" "echo fault-set") ;;
    *) cmds+=("sed -i '/^excludepkgs=/d' /etc/dnf/dnf.conf" "echo 'excludepkgs=$pkg' >> /etc/dnf/dnf.conf" "echo fault-set") ;;
  esac
  params="$(python3 -c 'import json,sys; print(json.dumps({"commands": sys.argv[1:]}))' "${cmds[@]}")"
  cmd="$(aws ssm send-command --document-name AWS-RunShellScript --instance-ids "$id" --comment "defense-factory lab fault" \
    --parameters "$params" --query Command.CommandId --output text)"
  aws ssm wait command-executed --command-id "$cmd" --instance-id "$id"
  record "fault on $STACK-$server: $pkg $name"
  echo "$STACK-$server: $(aws ssm get-command-invocation --command-id "$cmd" --instance-id "$id" --query StandardOutputContent --output text)"
}

# For the rule-check test only (Goal 9). It adds one inbound rule to the security group of this stack, so that
# Prowler has a real failed rule to report and the page has one to fix. The rule reaches nothing: it allows
# TCP 3389 from the IPv6 internet, the lab servers have no IPv6 address, and nothing listens on that port.
cmd_rule_fault() {
  check_account
  local group rules
  group="$(aws cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id ServerGroup --query StackResourceDetail.PhysicalResourceId --output text)"
  case "${1:-}" in
    open)
      # Asking twice is fine: the rule is added only when the group has no inbound rule.
      [ "$(aws ec2 describe-security-group-rules --filters "Name=group-id,Values=$group" --query 'length(SecurityGroupRules[?!IsEgress])' --output text)" != "0" ] ||
      aws ec2 authorize-security-group-ingress --group-id "$group" \
        --ip-permissions 'IpProtocol=tcp,FromPort=3389,ToPort=3389,Ipv6Ranges=[{CidrIpv6=::/0,Description=defense-factory rule fault for a test}]' > /dev/null ;;
    clear)
      rules="$(aws ec2 describe-security-group-rules --filters "Name=group-id,Values=$group" --query 'SecurityGroupRules[?!IsEgress].SecurityGroupRuleId' --output text)"
      # shellcheck disable=SC2086
      [ -z "$rules" ] || aws ec2 revoke-security-group-ingress --group-id "$group" --security-group-rule-ids $rules > /dev/null ;;
    *) die "Usage: lab/lab.sh rule-fault <open|clear>" ;;
  esac
  record "rule fault on the security group of $STACK: $1"
  echo "Inbound rules on the security group of $STACK: $(aws ec2 describe-security-group-rules --filters "Name=group-id,Values=$group" --query 'length(SecurityGroupRules[?!IsEgress])' --output text)"
}

# Goal X (#613), for the network-protection test only. Server b gets a second security group with ONE inbound rule: ssh from 192.0.2.0/24,
# a range set aside for examples (RFC 5737). Nothing is ever there, so nothing is opened to the internet. Server a keeps the stack's group,
# which has no inbound rule. The test then shows two different answers for two servers. "clear" puts server b back and deletes the group.
net_probe_group() { aws ec2 describe-security-groups --filters "Name=group-name,Values=$STACK-net-probe" --query 'SecurityGroups[0].GroupId' --output text; }
cmd_net_rule() {
  case "${1:-}" in open|clear) ;; *) die "Usage: lab/lab.sh net-rule <open|clear>" ;; esac
  check_account
  local id base group vpc
  id="$(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=tag:Name,Values=$STACK-b" \
    Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)"
  [ "$id" != "None" ] || die "Server $STACK-b is not running."
  base="$(aws cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id ServerGroup --query StackResourceDetail.PhysicalResourceId --output text)"
  group="$(net_probe_group)"
  case "${1:-}" in
    open)
      if [ "$group" = "None" ]; then
        vpc="$(aws ec2 describe-instances --instance-ids "$id" --query 'Reservations[0].Instances[0].VpcId' --output text)"
        group="$(aws ec2 create-security-group --group-name "$STACK-net-probe" --description "Defense Factory network test. Delete it." --vpc-id "$vpc" \
          --tag-specifications "ResourceType=security-group,Tags=[{Key=Name,Value=$STACK-net-probe},{Key=project,Value=defense-factory},{Key=owner,Value=amit},{Key=environment,Value=lab},{Key=purpose,Value=network-test},{Key=cleanup,Value=delete},{Key=created,Value=$(date -u +%F)},{Key=Lab,Value=$LAB},{Key=Owner,Value=$OWNER},{Key=TTL,Value=$(TZ=UTC date -v+"$TTL_HOURS"H +%FT%TZ 2>/dev/null || TZ=UTC date -d "+$TTL_HOURS hours" +%FT%TZ)}]" \
          --query GroupId --output text)"
        aws ec2 authorize-security-group-ingress --group-id "$group" \
          --ip-permissions 'IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=192.0.2.0/24,Description=defense-factory network test}]' > /dev/null
      fi
      # Every time: a first run that stopped after the group was made leaves a group with no rule. A rule that is already there is not an error.
      aws ec2 authorize-security-group-ingress --group-id "$group" \
        --ip-permissions 'IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=192.0.2.0/24,Description=defense-factory network test}]' > /dev/null 2>&1 || true
      aws ec2 modify-instance-attribute --instance-id "$id" --groups "$base" "$group" ;;
    clear)
      aws ec2 modify-instance-attribute --instance-id "$id" --groups "$base"
      [ "$group" = "None" ] || aws ec2 delete-security-group --group-id "$group" ;;
    *) die "Usage: lab/lab.sh net-rule <open|clear>" ;;
  esac
  record "network test group on $STACK-b: $1"
  echo "Security groups of $STACK-b: $(aws ec2 describe-instances --instance-ids "$id" --query 'length(Reservations[0].Instances[0].SecurityGroups)' --output text). Network test groups: $([ "$(net_probe_group)" = None ] && echo 0 || echo 1)"
}
# After the stack is gone: the test group, if it is still there (the servers that held it no longer exist).
net_probe_sweep() {
  local group n
  for n in 1 2 3 4 5 6; do
    group="$(net_probe_group)"; [ "$group" != "None" ] || return 0
    aws ec2 delete-security-group --group-id "$group" > /dev/null 2>&1 && { record "network test group deleted"; return 0; }
    sleep 10
  done
  echo "The network test group of $STACK is still there. Delete it with: aws ec2 delete-security-group --group-id <its id>"
}

# For the tidy-up test only (Goal 10). It plants two leftovers of this project, so that the cost card has
# something real to show and to delete: a 1 GiB disk that no server uses, and a snapshot of it that no image uses.
# Both carry this project's tags and the purpose "tidy-up-test". They cost about USD 0.15 a month until deleted.
cmd_leftovers() {
  check_account
  local tags zone disk snap id
  case "${1:-}" in
    plant)
      [ "$(aws ec2 describe-volumes --filters "${LEFTOVER_FILTERS[@]}" --query "length(Volumes${PICK})" --output text)" = "0" ] || die "Leftovers are already planted. Run 'leftovers clear' first."
      tags="{Key=project,Value=defense-factory},{Key=owner,Value=amit},{Key=environment,Value=lab},{Key=purpose,Value=tidy-up-test},{Key=cleanup,Value=delete},{Key=created,Value=$(date -u +%F)},{Key=Lab,Value=$LAB},{Key=Owner,Value=$OWNER},{Key=TTL,Value=$(TZ=UTC date -v+"$TTL_HOURS"H +%FT%TZ 2>/dev/null || TZ=UTC date -d "+$TTL_HOURS hours" +%FT%TZ)}"
      zone="$(aws ec2 describe-availability-zones --query 'AvailabilityZones[0].ZoneName' --output text)"
      disk="$(aws ec2 create-volume --availability-zone "$zone" --size 1 --volume-type gp3 --encrypted \
        --tag-specifications "ResourceType=volume,Tags=[{Key=Name,Value=$STACK-leftover-disk},$tags]" --query VolumeId --output text)"
      aws ec2 wait volume-available --volume-ids "$disk"
      snap="$(aws ec2 create-snapshot --volume-id "$disk" --description "Defense Factory tidy-up test. Delete it." \
        --tag-specifications "ResourceType=snapshot,Tags=[{Key=Name,Value=$STACK-leftover-snapshot},$tags]" --query SnapshotId --output text)"
      aws ec2 wait snapshot-completed --snapshot-ids "$snap"
      record "leftovers planted: $disk $snap" ;;
    clear)
      for id in $(aws ec2 describe-snapshots --owner-ids self --filters "${LEFTOVER_FILTERS[@]}" --query "Snapshots${PICK}.SnapshotId" --output text); do aws ec2 delete-snapshot --snapshot-id "$id"; record "leftover snapshot deleted: $id"; done
      for id in $(aws ec2 describe-volumes --filters "${LEFTOVER_FILTERS[@]}" --query "Volumes${PICK}.VolumeId" --output text); do aws ec2 delete-volume --volume-id "$id"; record "leftover disk deleted: $id"; done ;;
    *) die "Usage: lab/lab.sh leftovers <plant|clear>" ;;
  esac
  echo "Planted leftovers of this project: $(aws ec2 describe-volumes --filters "${LEFTOVER_FILTERS[@]}" --query "length(Volumes${PICK})" --output text) disks, $(aws ec2 describe-snapshots --owner-ids self --filters "${LEFTOVER_FILTERS[@]}" --query "length(Snapshots${PICK})" --output text) snapshots"
}

# For the S3 test only (Goal 16). Two sample buckets of this lab: no object, never public, private bucket names with a short suffix from the account (no account number).
# Bucket a lacks Block Public Access, a TLS-only rule and versioning. Bucket b has the first two and lacks versioning. Both carry this project's tags, Lab=<name> and a TTL.
# "clear" deletes only a bucket whose name starts with this lab's prefix AND whose tags are this project's and this lab's (checked on the bucket itself). Cost: none to speak of.
bucket_prefix() { echo "defense-factory-$LAB-sample-"; }
bucket_suffix() { printf '%s' "$(tr -d '[:space:]' < "$ACCOUNT_FILE")" | shasum -a 256 | cut -c1-6; }
own_bucket() {  # true when this bucket carries this project's tag and this lab's Lab tag
  local tags; tags="$(aws s3api get-bucket-tagging --bucket "$1" --query "length(TagSet[?(Key=='project' && Value=='defense-factory') || (Key=='Lab' && Value=='$LAB')])" --output text 2>/dev/null)" || return 1
  [ "$tags" = "2" ]
}
list_own_buckets() {
  local b; for b in $(aws s3api list-buckets --query "Buckets[?starts_with(Name, '$(bucket_prefix)')].Name" --output text); do own_bucket "$b" && echo "$b"; done
}
cmd_buckets() {
  check_account
  [ -n "$LAB" ] || die "A lab name is needed."
  local b n expires tags
  case "${1:-}" in
    plant)
      # The buckets are changed in the lab, so a run holds this lab's lock. "up" holds it while the stack lives (lab/e2e.sh). With no lock, plant takes one (and clear frees it).
      if [ -e "$LOCK" ]; then grep -q "stack $STACK\$" "$LOCK" || grep -q " buckets" "$LOCK" || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null). Another run uses this name."
      else mkdir -p "$LOCK_DIR"; (set -o noclobber; echo "$OWNER $(TZ=Asia/Singapore date '+%F %H:%M') SGT buckets" > "$LOCK") 2>/dev/null || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null)."; fi
      # A second plant is not an error: both buckets are already there, which is what the caller wanted. One bucket only (an interrupted plant) is still a stop.
      if [ -n "$(list_own_buckets)" ]; then
        [ "$(list_own_buckets | grep -c .)" = 2 ] || die "Sample buckets are only partly planted. Run 'buckets clear' first."
        echo "Sample buckets: already there (OK)."; return 0
      fi
      expires="$(TZ=UTC date -v+"$TTL_HOURS"H +%F 2>/dev/null || TZ=UTC date -d "+$TTL_HOURS hours" +%F)"
      tags="TagSet=[{Key=project,Value=defense-factory},{Key=owner,Value=amit},{Key=environment,Value=lab},{Key=purpose,Value=s3-sample},{Key=cleanup,Value=delete},{Key=created,Value=$(date -u +%F)},{Key=Lab,Value=$LAB},{Key=Owner,Value=$OWNER},{Key=TTL,Value=$expires}"
      for n in a b; do
        b="$(bucket_prefix)$n-$(bucket_suffix)"
        aws s3api create-bucket --bucket "$b" --create-bucket-configuration "LocationConstraint=$AWS_REGION" > /dev/null
        aws s3api put-bucket-tagging --bucket "$b" --tagging "$tags,{Key=Name,Value=$b}]"
        if [ "$n" = a ]; then
          # A new bucket has Block Public Access on. Bucket a lacks it (no policy and no ACL grants anything, so it is still private).
          aws s3api delete-public-access-block --bucket "$b"
        else
          aws s3api put-bucket-policy --bucket "$b" --policy "$(printf '{"Version":"2012-10-17","Statement":[{"Sid":"DenyInsecureTransport","Effect":"Deny","Principal":"*","Action":"s3:*","Resource":["arn:aws:s3:::%s","arn:aws:s3:::%s/*"],"Condition":{"Bool":{"aws:SecureTransport":"false"}}}]}' "$b" "$b")"
        fi
        record "sample bucket planted: $b"
      done ;;
    clear)
      for b in $(list_own_buckets); do aws s3api delete-bucket --bucket "$b"; record "sample bucket deleted: $b"; done
      # A lock that plant took (no stack) is freed here, when no sample bucket is left. A lock of "up" stays.
      [ -n "$(list_own_buckets)" ] || { ! grep -q " buckets" "$LOCK" 2>/dev/null || free_lock; } ;;
    *) die "Usage: lab/lab.sh buckets <plant|clear>" ;;
  esac
  echo "Sample buckets of this lab: $(list_own_buckets | grep -c . || true)"
}

# For the container images test only (Goal 12). One ECR repo of this lab (defense-factory-<lab>-images) with two small sample images, made with plain docker
# (create, cp, commit, push: it works on any docker runtime; no buildx, no OrbStack-only feature):
# a-old = a one-file app on an OLD pinned Amazon Linux 2023 base (it has known package vulnerabilities); b-current = the same app on the newest 2023.x base.
# The repo carries this project's tags, Lab=<name> and a TTL. "clear" deletes only a repo whose name is this lab's AND whose tags are this project's and this lab's
# (checked on the repo itself), and reads back. Cost: a few cents a month at most; the lab TTL removes it.
OLD_BASE="public.ecr.aws/amazonlinux/amazonlinux:2023.0.20230315.0"
BASE_REPO="public.ecr.aws/amazonlinux/amazonlinux"
repo_name() { echo "defense-factory-$LAB-images"; }
repo_exists() { aws ecr describe-repositories --repository-names "$(repo_name)" --query 'repositories[0].repositoryName' --output text > /dev/null 2>&1; }
own_repo() {  # true when the repo has this project's tag and this lab's Lab tag
  local arn tags
  arn="$(aws ecr describe-repositories --repository-names "$(repo_name)" --query 'repositories[0].repositoryArn' --output text 2>/dev/null)" || return 1
  tags="$(aws ecr list-tags-for-resource --resource-arn "$arn" --query "length(tags[?(Key=='project' && Value=='defense-factory') || (Key=='Lab' && Value=='$LAB')])" --output text 2>/dev/null)" || return 1
  [ "$tags" = "2" ]
}
# The newest 2023.x tag of the public base repo (one page of the registry's tag list; a full page of 1000 is refused, not guessed).
newest_base() {
  local tok list
  tok="$(curl -fsS https://public.ecr.aws/token/ | sed -E 's/.*"token":"([^"]+)".*/\1/')" || return 1
  list="$(curl -fsS -H "Authorization: Bearer $tok" "https://public.ecr.aws/v2/amazonlinux/amazonlinux/tags/list?n=1000" | tr ',' '\n' | grep -oE '"[^"]+"' | tr -d '"')" || return 1
  [ "$(echo "$list" | grep -c .)" -lt 1000 ] || return 1
  echo "$list" | grep -E '^2023\.[0-9]+\.[0-9]{8}\.[0-9]$' | sort -V | tail -1
}
# One sample image: the app file on a base, as a new image of the lab's repo. No container is left behind.
make_image() {  # <base> <tag> <dir with app.txt>
  local c rc=0
  c="$(docker create --platform linux/amd64 "$1")" || return 1
  docker cp "$3/app.txt" "$c:/app.txt" > /dev/null && docker commit "$c" "$2" > /dev/null || rc=1
  docker rm "$c" > /dev/null || rc=1
  return $rc
}
cmd_containers() {
  check_account
  [ -n "$LAB" ] || die "A lab name is needed."
  local uri host dc tmp expires newest
  case "${1:-}" in
    plant)
      command -v docker > /dev/null && docker info > /dev/null 2>&1 || die "docker is needed to make the sample images, and it must be running. Nothing was made."
      newest="$(newest_base)" || true; [ -n "$newest" ] || die "Could not read the newest Amazon Linux 2023 tag. Nothing was made."
      if [ -e "$LOCK" ]; then grep -q "stack $STACK\$" "$LOCK" || grep -q " containers" "$LOCK" || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null). Another run uses this name."
      else mkdir -p "$LOCK_DIR"; (set -o noclobber; echo "$OWNER $(TZ=Asia/Singapore date '+%F %H:%M') SGT containers" > "$LOCK") 2>/dev/null || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null)."; fi
      ! repo_exists || die "Repo $(repo_name) already exists. Run 'containers clear' first (it deletes only a repo of this lab)."
      expires="$(TZ=UTC date -v+"$TTL_HOURS"H +%FT%TZ 2>/dev/null || TZ=UTC date -d "+$TTL_HOURS hours" +%FT%TZ)"
      aws ecr create-repository --repository-name "$(repo_name)" --image-scanning-configuration scanOnPush=false --image-tag-mutability IMMUTABLE \
        --tags Key=project,Value=defense-factory Key=owner,Value=amit Key=environment,Value=lab Key=purpose,Value=container-sample Key=cleanup,Value=delete \
        "Key=created,Value=$(date -u +%F)" "Key=Lab,Value=$LAB" "Key=Owner,Value=$OWNER" "Key=TTL,Value=$expires" "Key=Name,Value=$(repo_name)" > /dev/null
      record "sample repo planted: $(repo_name)"
      uri="$(aws ecr describe-repositories --repository-names "$(repo_name)" --query 'repositories[0].repositoryUri' --output text)"; host="${uri%%/*}"
      # A private Docker config, so the login never touches the owner's own ~/.docker. DOCKER_HOST keeps the runtime the owner already uses.
      dc="$(mktemp -d)"; tmp="$(mktemp -d)"; echo '{}' > "$dc/config.json"
      export DOCKER_HOST="${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}" DOCKER_CONFIG="$dc"
      aws ecr get-login-password | docker login --username AWS --password-stdin "$host" > /dev/null 2>&1
      printf 'sample app\n' > "$tmp/app.txt"
      make_image "$OLD_BASE" "$uri:a-old" "$tmp" && make_image "$BASE_REPO:$newest" "$uri:b-current" "$tmp" \
        && docker push -q "$uri:a-old" > /dev/null && docker push -q "$uri:b-current" > /dev/null || { /bin/rm -rf "$dc" "$tmp"; die "The sample images were not made or not pushed. Run 'containers clear'."; }
      docker image rm "$uri:a-old" "$uri:b-current" > /dev/null 2>&1 || true
      /bin/rm -rf "$dc" "$tmp"; unset DOCKER_CONFIG
      record "sample images planted: $(repo_name):a-old (base 2023.0.20230315.0), :b-current (base $newest)" ;;
    clear)
      if repo_exists; then
        if own_repo; then aws ecr delete-repository --repository-name "$(repo_name)" --force > /dev/null; record "sample repo deleted: $(repo_name)"
        else echo "Repo $(repo_name) has no tag of this project and lab. It is not deleted." >&2; fi
      fi
      # A lock that plant took (no stack) is freed here, when no repo is left. A lock of "up" stays.
      repo_exists || { ! grep -q " containers" "$LOCK" 2>/dev/null || free_lock; } ;;
    *) die "Usage: lab/lab.sh containers <plant|clear>" ;;
  esac
  echo "Sample repos of this lab: $(repo_exists && echo 1 || echo 0)"
}

# ---------- sample Lambda functions (Goal 13) ----------
fn_prefix() { echo "defense-factory-$LAB-fn-"; }
fn_stack() { echo "defense-factory-$LAB-fn"; }
# True when the function carries this project's tag and this lab's Lab tag.
own_fn() {
  local arn
  arn="$(aws lambda get-function-configuration --function-name "$1" --query FunctionArn --output text 2>/dev/null)" || return 1
  aws lambda list-tags --resource "$arn" --output json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s).Tags||{};process.exit(t.project==="defense-factory"&&t.Lab===process.argv[1]?0:1)})' "$LAB"
}
own_fn_names() { aws lambda list-functions --query "Functions[?starts_with(FunctionName, '$(fn_prefix)')].FunctionName" --output text | tr '\t' '\n' | grep . || true; }
fn_count() { own_fn_names | grep -c . || true; }
fn_stack_exists() { aws cloudformation describe-stacks --stack-name "$(fn_stack)" > /dev/null 2>&1; }
# One sample function: a zip of the folder, created with this lab's role and tags. The role may need a moment before Lambda can take it.
make_fn() {  # <name> <runtime> <dir> <role arn> <expires>
  local zip="$3.zip" i
  (cd "$3" && zip -qr "$zip" .)
  for i in 1 2 3 4 5 6; do
    if aws lambda create-function --function-name "$1" --runtime "$2" --role "$4" --handler index.handler --zip-file "fileb://$zip" --timeout 10 --memory-size 128 \
      --tags "project=defense-factory,owner=amit,environment=lab,purpose=function-sample,Lab=$LAB,Owner=$OWNER,TTL=$5,Name=$1,created=$(date -u +%F)" > /dev/null 2>"$3.err"; then return 0; fi
    grep -q "cannot be assumed" "$3.err" || { cat "$3.err" >&2; return 1; }
    sleep 5
  done
  cat "$3.err" >&2; return 1
}
cmd_functions() {
  check_account
  [ -n "$LAB" ] || die "A lab name is needed."
  local expires tmp arn n i
  case "${1:-}" in
    plant)
      command -v zip > /dev/null && command -v python3 > /dev/null || die "zip and python3 are needed to make the sample functions. Nothing was made."
      if [ -e "$LOCK" ]; then grep -q "stack $STACK\$" "$LOCK" || grep -q " functions" "$LOCK" || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null). Another run uses this name."
      else mkdir -p "$LOCK_DIR"; (set -o noclobber; echo "$OWNER $(TZ=Asia/Singapore date '+%F %H:%M') SGT functions" > "$LOCK") 2>/dev/null || die "Lab $LAB is locked: $(cat "$LOCK" 2>/dev/null)."; fi
      [ "$(fn_count)" = "0" ] && ! fn_stack_exists || die "Sample functions or their role stack already exist. Run 'functions clear' first."
      expires="$(TZ=UTC date -v+"$TTL_HOURS"H +%FT%TZ 2>/dev/null || TZ=UTC date -d "+$TTL_HOURS hours" +%FT%TZ)"
      aws cloudformation deploy --template-file "$HERE/fn-role.yaml" --stack-name "$(fn_stack)" --parameter-overrides "Lab=$LAB" "Ttl=$expires" --capabilities CAPABILITY_NAMED_IAM \
        --tags project=defense-factory owner=amit environment=lab purpose=function-sample-role "created=$(date -u +%F)" "Name=$(fn_stack)" "Lab=$LAB" "TTL=$expires" --no-fail-on-empty-changeset > /dev/null
      record "function role stack planted: $(fn_stack)"
      arn="$(aws cloudformation describe-stacks --stack-name "$(fn_stack)" --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text)"
      tmp="$(mktemp -d)"; mkdir -p "$tmp/a" "$tmp/b"
      cat > "$tmp/a/index.py" <<'PY'
import sys
def handler(event, context):
    out = {"python": "%d.%d.%d" % sys.version_info[:3]}
    try:
        import urllib3
        out["urllib3"] = urllib3.__version__
    except ImportError:
        pass
    return out
PY
      cp "$tmp/a/index.py" "$tmp/b/index.py"
      # b: the newest runtime, but an old library inside the code (urllib3 1.26.4 has known findings).
      python3 -I -m pip install --quiet --no-deps --no-compile --only-binary=:all: --python-version 3.13 --implementation cp --platform manylinux2014_x86_64 --platform any --target "$tmp/b" "urllib3==1.26.4" \
        || { /bin/rm -rf "$tmp"; die "pip could not fetch urllib3 1.26.4. Run 'functions clear'."; }
      make_fn "$(fn_prefix)old-runtime" python3.8 "$tmp/a" "$arn" "$expires" && make_fn "$(fn_prefix)old-library" python3.13 "$tmp/b" "$arn" "$expires" \
        || { /bin/rm -rf "$tmp"; die "A sample function was not made. Run 'functions clear'."; }
      # A new role can be taken by Lambda for a create and still be refused for a later update. Settle it: a no-change update must go through for each function.
      for n in old-runtime old-library; do
        for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
          aws lambda wait function-active-v2 --function-name "$(fn_prefix)$n"
          aws lambda update-function-configuration --function-name "$(fn_prefix)$n" --timeout 10 > /dev/null 2>"$tmp/settle.err" && break
          grep -q "cannot be assumed" "$tmp/settle.err" || { cat "$tmp/settle.err" >&2; break; }
          sleep 5
        done
        aws lambda wait function-updated-v2 --function-name "$(fn_prefix)$n"
      done
      /bin/rm -rf "$tmp"
      record "sample functions planted: $(fn_prefix)old-runtime (python3.8), $(fn_prefix)old-library (python3.13, urllib3 1.26.4)" ;;
    clear)
      for n in $(own_fn_names); do
        if own_fn "$n"; then aws lambda delete-function --function-name "$n"; record "sample function deleted: $n"
        else echo "Function $n has no tag of this project and lab. It is not deleted." >&2; fi
      done
      if fn_stack_exists; then
        if [ "$(aws cloudformation describe-stacks --stack-name "$(fn_stack)" --query "length(Stacks[0].Tags[?(Key=='project' && Value=='defense-factory') || (Key=='Lab' && Value=='$LAB')])" --output text)" = "2" ]; then
          aws cloudformation delete-stack --stack-name "$(fn_stack)"; aws cloudformation wait stack-delete-complete --stack-name "$(fn_stack)"; record "function role stack deleted: $(fn_stack)"
        else echo "Stack $(fn_stack) has no tag of this project and lab. It is not deleted." >&2; fi
      fi
      # A lock that plant took (no stack of the lab) is freed here, when nothing is left. A lock of "up" stays.
      { [ "$(fn_count)" != "0" ] || fn_stack_exists; } || { ! grep -q " functions" "$LOCK" 2>/dev/null || free_lock; } ;;
    *) die "Usage: lab/lab.sh functions <plant|clear>" ;;
  esac
  echo "Sample functions of this lab: $(fn_count)"
}

# Goal 19: deletes the lab stacks of this project whose TTL is over, of any lab, with what each one left
# (its images, its snapshots from before a fix, its planted leftovers). Only stacks named defense-factory-lab-<name>
# (or the one legacy stack) that carry this project's tag. A stack with no TTL is listed and left for a person.
cmd_janitor() {
  check_account
  local listed expired name lab own_lab="$LAB" n=0
  listed="$(all_stacks)"
  expired="$(node "$HERE/tools/lab-name.ts" expired <<< "$listed")" || die "Could not read the stacks."
  while read -r name lab; do
    [ -n "$name" ] || continue
    n=$((n + 1))
    echo "Expired: $name (lab ${lab/-/legacy}). Deleting it."
    # One stack that cannot be deleted does not stop the others. The read-back below counts it as left.
    if ! { aws cloudformation update-termination-protection --no-enable-termination-protection --stack-name "$name" > /dev/null &&
      aws cloudformation delete-stack --stack-name "$name" && record "janitor: delete requested: stack $name" &&
      aws cloudformation wait stack-delete-complete --stack-name "$name"; }; then
      echo "Not deleted: $name. Look at it in CloudFormation." >&2; record "janitor: NOT deleted: stack $name"; continue
    fi
    record "janitor: delete complete: stack $name"
    # What that lab made outside its stack: images, snapshots from before a fix, planted leftovers, all with its Lab tag.
    if [ "$lab" != "-" ]; then LAB="$lab"; set_filters; ib_clear; delete_images; delete_before_fix; cmd_leftovers clear; cmd_buckets clear; cmd_containers clear; cmd_functions clear; rm -f "$LOCK_DIR/$lab.lock"; fi
  done <<< "$expired"
  # What the time before Goal 19 left has no Lab tag. Once the legacy stack is gone, no lab can use it any more: delete it.
  if [ "$(aws cloudformation describe-stacks --stack-name "$LEGACY_STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null || echo NONE)" = "NONE" ]; then
    LAB=""; set_filters; delete_images; delete_before_fix; cmd_leftovers clear
  fi
  LAB="$own_lab"; set_filters
  # Read-back: no expired lab stack is left.
  echo "Expired lab stacks deleted: $n. Expired lab stacks left: $(all_stacks | node "$HERE/tools/lab-name.ts" expired | grep -c . || true). Lab stacks now: $(all_stacks | node "$HERE/tools/lab-name.ts" count) of $MAX_STACKS."
}

# The one shared thing (Issue #157): the role and instance profile that let Systems Manager reach the servers, in lab/base.yaml.
# It is a stack of its own, so "base down" removes it and a read-back shows nothing is left.
# Every stack of the account, as the lab-name tool reads them. A failed read stops the script: an empty answer must never count as "no stacks".
# The error text stays apart from the JSON: only the JSON is printed on success, only the error text is shown on failure.
inventory() {
  local out err_file err
  err_file="$(mktemp)"
  if out="$(aws cloudformation describe-stacks --query 'Stacks[].{name:StackName,status:StackStatus,tags:Tags}' --output json 2>"$err_file")"; then
    /bin/rm -f "$err_file"; printf '%s' "$out"
  else
    err="$(cat "$err_file")"; /bin/rm -f "$err_file"
    die "Could not read the stacks of the account ($err). Nothing was changed."
  fi
}
# The status of the base stack. "NONE" only when AWS says the stack does not exist; any other error (access, network) stops the script.
base_state() {
  local out
  if out="$(aws cloudformation describe-stacks --stack-name "$BASE_STACK" --query 'Stacks[0].StackStatus' --output text 2>&1)"; then echo "$out"
  elif [[ "$out" == *"does not exist"* ]]; then echo NONE
  else die "Could not read the base stack ($out). Nothing was changed."; fi
}
# Is the instance profile gone? Yes only when AWS answers NoSuchEntity; any other error stops the script.
profile_gone() {
  local out
  if out="$(aws iam get-instance-profile --instance-profile-name "$INSTANCE_PROFILE" --query 'InstanceProfile.InstanceProfileName' --output text 2>&1)"; then return 1
  elif [[ "$out" == *NoSuchEntity* ]]; then return 0
  else die "Could not read the instance profile ($out)."; fi
}
cmd_base() {
  case "${1:-}" in up|down|status) ;; *) die "Usage: lab/lab.sh base <up|down|status>" ;; esac
  check_account
  local st; st="$(base_state)"
  case "$1" in
    status) echo "Base stack $BASE_STACK: $st" ;;
    up)
      case "$st" in
        CREATE_COMPLETE|UPDATE_COMPLETE)
          ! profile_gone || die "Base stack $BASE_STACK is $st but instance profile '$INSTANCE_PROFILE' is missing. Look at it in CloudFormation."
          echo "Base stack $BASE_STACK: $st, instance profile read back (nothing to do)."; return 0 ;;
        NONE) ;;
        *) die "Base stack $BASE_STACK is $st: not usable. Look at it in CloudFormation. Nothing was changed." ;;
      esac
      local out
      if ! out="$(aws cloudformation create-stack --stack-name "$BASE_STACK" --template-body "file://$HERE/base.yaml" --capabilities CAPABILITY_NAMED_IAM \
        --tags Key=project,Value=defense-factory Key=owner,Value=amit Key=environment,Value=lab Key=purpose,Value=server-ssm-role Key=TTL,Value=keep Key=Name,Value="$BASE_STACK" "Key=created,Value=$(date -u +%F)" \
        --on-failure DELETE --query StackId --output text 2>&1)"; then
        # Another run may have made it a moment ago: then wait for that one. Any other error stops here.
        [[ "$out" == *AlreadyExists* ]] || die "The base stack was not created ($out)."
        echo "Base stack $BASE_STACK was made at the same moment by another run: waiting for it."
      fi
      aws cloudformation wait stack-create-complete --stack-name "$BASE_STACK" || die "The base stack did not complete."
      st="$(base_state)"
      [ "$st" = "CREATE_COMPLETE" ] || [ "$st" = "UPDATE_COMPLETE" ] || die "Base stack $BASE_STACK ended as $st."
      ! profile_gone || die "Read-back: instance profile '$INSTANCE_PROFILE' not found."
      record "base up: $BASE_STACK"; echo "Base stack $BASE_STACK: $st. Instance profile $INSTANCE_PROFILE: read back." ;;
    down)
      # The base is shared by every lab stack: read the inventory first and delete only when it is read and holds no lab stack.
      local inv count; inv="$(inventory)"
      count="$(printf '%s' "$inv" | node "$HERE/tools/lab-name.ts" count)" || die "Could not count the lab stacks. Nothing was changed."
      [ "$count" = "0" ] || die "$count lab stack(s) still exist. Run 'down' for them first. Nothing was changed."
      if [ "$st" = "NONE" ]; then
        profile_gone || die "No base stack, but instance profile '$INSTANCE_PROFILE' exists: it is not ours to delete."
        echo "Base stack $BASE_STACK: not there; instance profile gone."; return 0
      fi
      aws cloudformation delete-stack --stack-name "$BASE_STACK" || die "The base stack was not deleted."
      aws cloudformation wait stack-delete-complete --stack-name "$BASE_STACK" || die "The base stack did not delete."
      profile_gone || die "Read-back: instance profile '$INSTANCE_PROFILE' is still there."
      record "base down: $BASE_STACK"; echo "Base stack $BASE_STACK: deleted. Read back: instance profile gone." ;;
  esac
}

# Goal 23: what this project owns and what it costs this month, apart from every other project in the account.
# One tag does it: every resource this project makes already carries project=defense-factory (see docs/COST.md).
# These commands change no resource. They set up the view: a cost allocation tag, a budget (tracks only, no alert) and a resource group.
PROJECT_TAG="project"; PROJECT_VALUE="defense-factory"
PROJECT_BUDGET_USD="${DF_PROJECT_BUDGET_USD:-15}"
cmd_project() {
  case "${1:-}" in setup|show|list) ;; *) die "Usage: lab/lab.sh project <setup|show|list>" ;; esac
  check_account
  # check_account proved the caller is the expected lab account, so that file is the account id. An account may sit in an Organization with other accounts (the paid one did; the free lab account
  # does not). Either way every cost view and the budget below is filtered to this one account, so no other account's cost lands in the numbers.
  local account; account="$(tr -d '[:space:]' < "$ACCOUNT_FILE")"
  local budget_json; budget_json="{\"BudgetName\":\"$PROJECT_VALUE\",\"BudgetType\":\"COST\",\"TimeUnit\":\"MONTHLY\",\"BudgetLimit\":{\"Amount\":\"$PROJECT_BUDGET_USD\",\"Unit\":\"USD\"},\"CostFilters\":{\"LinkedAccount\":[\"$account\"],\"TagKeyValue\":[\"user:$PROJECT_TAG\$$PROJECT_VALUE\"]}}"
  case "$1" in
    setup)
      # Cost Explorer and Budgets are global services: they live in us-east-1.
      aws ce update-cost-allocation-tags-status --region us-east-1 --cost-allocation-tags-status "TagKey=$PROJECT_TAG,Status=Active" >/dev/null \
        || die "Could not activate the cost allocation tag."
      # Only one backfill request is allowed in 24 hours: that one error is fine, every other error stops here.
      local bf_out
      if bf_out="$(aws ce start-cost-allocation-tag-backfill --region us-east-1 --backfill-from "$(date -u +%Y-%m-01T00:00:00Z)" 2>&1)"; then echo "Backfill of this month's tag data: asked for."
      elif [[ "$bf_out" == *BackfillLimitExceededException* ]]; then echo "Backfill: one was already asked for in the last 24 hours (fine). Tag data appears within 24 hours."
      else die "Backfill request failed: $bf_out"; fi
      if aws resource-groups get-group --group-name "$PROJECT_VALUE" >/dev/null 2>&1; then echo "Resource group $PROJECT_VALUE: exists."
      else
        aws resource-groups create-group --name "$PROJECT_VALUE" --description "Tagged resources of Defense Factory in ap-southeast-1" \
          --resource-query "{\"Type\":\"TAG_FILTERS_1_0\",\"Query\":\"{\\\"ResourceTypeFilters\\\":[\\\"AWS::AllSupported\\\"],\\\"TagFilters\\\":[{\\\"Key\\\":\\\"$PROJECT_TAG\\\",\\\"Values\\\":[\\\"$PROJECT_VALUE\\\"]}]}\"}" \
          --tags "{\"project\":\"$PROJECT_VALUE\",\"owner\":\"amit\",\"environment\":\"lab\",\"purpose\":\"project-resource-group\",\"TTL\":\"keep\",\"Name\":\"$PROJECT_VALUE\",\"created\":\"$(date -u +%F)\"}" >/dev/null || die "Could not make the resource group."
        echo "Resource group $PROJECT_VALUE: made."
      fi
      # One budget, this account only. If it exists, bring it to this definition (an older one had no account filter).
      if aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name "$PROJECT_VALUE" >/dev/null 2>&1; then
        aws budgets update-budget --region us-east-1 --account-id "$account" --new-budget "$budget_json" || die "Could not update the budget."
      else
        aws budgets create-budget --region us-east-1 --account-id "$account" --budget "$budget_json" || die "Could not make the budget."
      fi
      # Read back the filters as JSON: exactly this account and exactly this project tag, nothing else.
      local read_back; read_back="$(aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name "$PROJECT_VALUE" \
        --query 'Budget.CostFilters' --output json)" || die "Budget not found after it was made."
      printf '%s' "$read_back" | WANT_ACCOUNT="$account" WANT_TAG="user:$PROJECT_TAG\$$PROJECT_VALUE" node -e '
        const f = JSON.parse(require("fs").readFileSync(0, "utf8") || "null") || {};
        const is = (v, want) => Array.isArray(v) && v.length === 1 && v[0] === want;
        if (!is(f.LinkedAccount, process.env.WANT_ACCOUNT)) { console.error("account"); process.exit(1); }
        if (!is(f.TagKeyValue, process.env.WANT_TAG)) { console.error("tag"); process.exit(2); }' \
        || die "Budget read-back does not show both filters (this account, and the $PROJECT_TAG=$PROJECT_VALUE tag)."
      echo "Budget $PROJECT_VALUE: ready (USD $PROJECT_BUDGET_USD a month, this account only, tracks only: it sends no alert)."
      echo "Setup done. Run 'lab/lab.sh project show'. Tag data can take up to 24 hours to appear." ;;
    show)
      local month_start tomorrow; month_start="$(date -u +%Y-%m-01)"; tomorrow="$(date -u -v+1d +%F 2>/dev/null || date -u -d tomorrow +%F)"
      echo "Cost this month so far (USD), this account only, by the $PROJECT_TAG tag:"
      aws ce get-cost-and-usage --region us-east-1 --time-period "Start=$month_start,End=$tomorrow" --granularity MONTHLY --metrics UnblendedCost \
        --filter "{\"Dimensions\":{\"Key\":\"LINKED_ACCOUNT\",\"Values\":[\"$account\"]}}" \
        --group-by "Type=TAG,Key=$PROJECT_TAG" --output json | node -e '
          const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const sum={};
          for(const r of d.ResultsByTime||[]) for(const x of r.Groups||[]){const v=x.Keys[0].replace(/^[^$]*\$/,"")||"(no project tag)"; sum[v]=(sum[v]||0)+Number(x.Metrics.UnblendedCost.Amount);}
          const rows=Object.entries(sum).sort((a,b)=>b[1]-a[1]);
          if(!rows.length){console.log("  (no tag data yet: it can take up to 24 hours after setup)");}
          for(const [v,n] of rows) console.log("  "+(Math.abs(n)<0.005?0:n).toFixed(2).padStart(8)+"  "+v);'
      echo "Budget:"
      local bud
      if bud="$(aws budgets describe-budget --region us-east-1 --account-id "$account" --budget-name "$PROJECT_VALUE" \
        --query 'Budget.[BudgetName,BudgetLimit.Amount,CalculatedSpend.ActualSpend.Amount]' --output text 2>&1)"; then
        printf '%s\n' "$bud" | awk '{printf "  %s: limit USD %s, spent so far USD %s\n",$1,$2,($3=="None"?"0 (no tag data yet)":$3)}'
      else echo "  not readable (run 'project setup' if it is not made): $(printf '%s' "$bud" | head -1)"; fi
      echo "Resource group $PROJECT_VALUE: $(aws resource-groups list-group-resources --group "$PROJECT_VALUE" --query 'length(ResourceIdentifiers[?ResourceType!=`AWS::ResourceGroups::Group`])' --output text 2>/dev/null || echo 'not made') tagged resources in $AWS_REGION. 'project list' shows them." ;;
    list)
      local out
      out="$(aws resource-groups list-group-resources --group "$PROJECT_VALUE" --query 'ResourceIdentifiers[?ResourceType!=`AWS::ResourceGroups::Group`].[ResourceType,ResourceArn]' --output text 2>&1)" \
        || die "Could not list resource group $PROJECT_VALUE (run 'project setup' if it is not made): $out"
      printf '%s\n' "$out" | sort ;;
  esac
}

# Goal 28 (Issue #166): the people who may sign in to the page. One stack of its own (lab/signin.yaml), like the base: "signin down" removes it, users included. It is ONE stack per account, shared by every lab, not one per lab (Issue #181 L4).
SIGNIN_STACK="defense-factory-signin"
COGNITO_FILE="${DF_COGNITO_FILE:-$HOME/.config/defense-factory/cognito.json}"
signin_state() {
  local out
  if out="$(aws cloudformation describe-stacks --stack-name "$SIGNIN_STACK" --query 'Stacks[0].StackStatus' --output text 2>&1)"; then echo "$out"
  elif [[ "$out" == *"does not exist"* ]]; then echo NONE
  else die "Could not read the sign-in stack ($out). Nothing was changed."; fi
}
signin_output() { aws cloudformation describe-stacks --stack-name "$SIGNIN_STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
cmd_signin() {
  case "${1:-}" in up|status|down|add|remove) ;; *) die "Usage: lab/lab.sh signin <up|status|down|add <e-mail>|remove <e-mail>>" ;; esac
  check_account
  local st; st="$(signin_state)"
  local mail="${2:-}"
  case "$1" in
    status) echo "Sign-in stack $SIGNIN_STACK: $st" ;;
    up)
      case "$st" in
        CREATE_COMPLETE|UPDATE_COMPLETE) ;;
        NONE)
          local out
          if ! out="$(aws cloudformation create-stack --stack-name "$SIGNIN_STACK" --template-body "file://$HERE/signin.yaml" \
            --tags Key=project,Value=defense-factory Key=owner,Value=amit Key=environment,Value=lab Key=purpose,Value=page-sign-in Key=TTL,Value=keep Key=Name,Value="$SIGNIN_STACK" "Key=created,Value=$(date -u +%F)" \
            --on-failure DELETE --query StackId --output text 2>&1)"; then
            [[ "$out" == *AlreadyExists* ]] || die "The sign-in stack was not created ($out)."
          fi
          aws cloudformation wait stack-create-complete --stack-name "$SIGNIN_STACK" || die "The sign-in stack did not complete."
          st="$(signin_state)"; [ "$st" = "CREATE_COMPLETE" ] || die "Sign-in stack $SIGNIN_STACK ended as $st." ;;
        *) die "Sign-in stack $SIGNIN_STACK is $st: not usable. Look at it in CloudFormation. Nothing was changed." ;;
      esac
      local cid; cid="$(signin_output ClientId)"
      [[ "$cid" =~ ^[a-z0-9]{10,40}$ ]] || die "Read-back: the client id of the pool cannot be read."
      mkdir -p "$(dirname "$COGNITO_FILE")"
      ( umask 077; printf '{"clientId":"%s","region":"%s"}\n' "$cid" "$AWS_REGION" > "$COGNITO_FILE" )
      record "signin up: $SIGNIN_STACK"; echo "Sign-in stack $SIGNIN_STACK: $st. Client id written to $COGNITO_FILE." ;;
    down)
      if [ "$st" = "NONE" ]; then /bin/rm -f "$COGNITO_FILE"; echo "Sign-in stack $SIGNIN_STACK: not there."; return 0; fi
      echo "Note: $SIGNIN_STACK is one pool for the whole lab account, shared by every lab (every worker). Deleting it removes the users of all of them."
      aws cloudformation delete-stack --stack-name "$SIGNIN_STACK" || die "The sign-in stack was not deleted."
      aws cloudformation wait stack-delete-complete --stack-name "$SIGNIN_STACK" || die "The sign-in stack did not delete."
      /bin/rm -f "$COGNITO_FILE"
      [ "$(signin_state)" = "NONE" ] || die "Read-back: the sign-in stack is still there."
      record "signin down: $SIGNIN_STACK"; echo "Sign-in stack $SIGNIN_STACK: deleted (its users with it). Read back: gone." ;;
    add|remove)
      [[ "$mail" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "Give one e-mail address: lab/lab.sh signin $1 <e-mail>"
      [ "$st" = "CREATE_COMPLETE" ] || [ "$st" = "UPDATE_COMPLETE" ] || die "Sign-in stack $SIGNIN_STACK is $st. Run 'signin up' first."
      local pool; pool="$(signin_output PoolId)"
      [[ "$pool" =~ ^[a-z0-9-]+_[A-Za-z0-9]+$ ]] || die "Read-back: the pool id cannot be read."
      if [ "$1" = add ]; then
        [ "${#DF_SIGNIN_PASSWORD}" -ge 12 ] 2>/dev/null || die "Set DF_SIGNIN_PASSWORD (12 or more characters, upper and lower case and a number) in the environment first."
        aws cognito-idp admin-create-user --user-pool-id "$pool" --username "$mail" --message-action SUPPRESS \
          --user-attributes "Name=email,Value=$mail" "Name=email_verified,Value=true" >/dev/null || die "The user was not made."
        # The password goes in by a file (JSON built by jq from the environment; mode 600, removed at once), so `ps` never shows it.
        local pwfile; pwfile="$(umask 077; mktemp)"
        jq -n --arg pool "$pool" --arg user "$mail" --arg pw "$DF_SIGNIN_PASSWORD" '{UserPoolId:$pool,Username:$user,Password:$pw,Permanent:true}' > "$pwfile"
        aws cognito-idp admin-set-user-password --cli-input-json "file://$pwfile" >/dev/null; local setrc=$?; rm -f "$pwfile"
        [ "$setrc" = 0 ] \
          || { aws cognito-idp admin-delete-user --user-pool-id "$pool" --username "$mail" >/dev/null 2>&1; die "The password was not set (the user was removed again)."; }
        record "signin add: $mail"; echo "User $mail: made, password set (not shown)."
      else
        aws cognito-idp admin-delete-user --user-pool-id "$pool" --username "$mail" >/dev/null || die "The user was not deleted."
        record "signin remove: $mail"; echo "User $mail: deleted."
      fi ;;
  esac
}

# Issue #165 (FUTURE row 31): one real call to each package document, to server a of this lab, after "up".
# A document pattern can pass the Systems Manager API and still be refused by the SSM agent on the server (its regex engine has a limit), and the bridge then hides it.
# No package is installed, updated or removed: the names are 40 names of 81 characters (the largest list the bridge sends) that no package has, and change number 999999 is assumed
# not to exist (a fresh lab server has a handful of changes; this is not checked), so the update and the undo stop at "no match". The one change each script makes is the
# marker file /var/lib/defense-factory/last-used, which resets the idle-cleanup clock of the server. The check only asks: did the agent RUN the script (an exit code of 0 or more)? An agent that refused the parameter gives -1.
cmd_ssm_check() {
  check_account
  local id; id="$(aws ec2 describe-instances --filters "Name=tag:aws:cloudformation:stack-name,Values=$STACK" "Name=tag:Name,Values=$STACK-a" \
    Name=instance-state-name,Values=running --query 'Reservations[0].Instances[0].InstanceId' --output text)"
  [ "$id" != "None" ] && [ -n "$id" ] || die "Server $STACK-a is not running. Run 'up' first."
  # A server that was just made takes a few minutes to show up in Systems Manager: wait up to 5 minutes for "Online".
  local ping="" w
  for w in $(seq 1 60); do
    ping="$(aws ssm describe-instance-information --filters "Key=InstanceIds,Values=$id" --query 'InstanceInformationList[0].PingStatus' --output text 2>/dev/null || true)"
    [ "$ping" = "Online" ] && break
    sleep 5
  done
  [ "$ping" = "Online" ] || die "Server $STACK-a is not Online in Systems Manager (${ping:-no answer}). Wait a minute, then run ssm-check again."
  local pad names="" i; pad="$(printf 'x%.0s' $(seq 1 72))"
  for i in $(seq -w 1 40); do names+="${names:+ }dfchk-$i-$pad"; done
  local -a docs=("$DOC_CHECK_PACKAGES" "$DOC_UPDATE_PACKAGES" "$DOC_UNDO_UPDATE")
  local -a params=("{\"Packages\":[\"$names\"]}" "{\"Packages\":[\"$names\"],\"Restart\":[\"no\"]}" '{"Transaction":["999999"]}')
  local n failed=0 doc cid out status code tries err_file; err_file="$(mktemp)"
  for n in 0 1 2; do
    doc="${docs[$n]}"
    if ! cid="$(aws ssm send-command --document-name "$doc" --instance-ids "$id" --parameters "${params[$n]}" --comment "lab ssm-check: no package is changed" \
        --query Command.CommandId --output text 2>"$err_file")"; then
      echo "FAIL $doc: Systems Manager refused the call: $(head -1 "$err_file" | cut -c1-200)"; failed=$((failed + 1)); continue
    fi
    status=""; code=""
    for tries in $(seq 1 24); do
      sleep 5
      out="$(aws ssm get-command-invocation --command-id "$cid" --instance-id "$id" --query '[Status,ResponseCode]' --output text 2>/dev/null)" || continue
      status="${out%%$'\t'*}"; code="${out##*$'\t'}"
      case "$status" in Success|Failed|Cancelled|TimedOut) break ;; esac
    done
    if [[ "$code" =~ ^[0-9]+$ ]]; then echo "ok   $doc: the agent ran it (status $status, exit code $code)."
    else echo "FAIL $doc: the agent did not run it (status ${status:-none}, exit code ${code:-none})."; failed=$((failed + 1)); fi
  done
  /bin/rm -f "$err_file"
  record "ssm-check: $failed of 3 package documents failed"
  [ "$failed" = 0 ] || die "$failed of 3 package documents were not run by the SSM agent."
  echo "All 3 package documents ran on server $STACK-a, with a full-size name list. No package was installed, updated or removed; the only change is the last-used marker file."
}

case "${1:-}" in
  show) cmd_show ;;
  up) cmd_up ;;
  update) cmd_update ;;
  servers) case "${2:-}" in 2|4|6|8) cmd_servers "$2" ;; *) die "Usage: lab/lab.sh servers <2|4|6|8>" ;; esac ;;
  status) cmd_status ;;
  down) cmd_down ;;
  images) cmd_images ;;
  fault) cmd_fault "${2:-}" "${3:-}" "${4:-}" ;;
  rule-fault) cmd_rule_fault "${2:-}" ;;
  net-rule) cmd_net_rule "${2:-}" ;;
  leftovers) cmd_leftovers "${2:-}" ;;
  buckets) cmd_buckets "${2:-}" ;;
  containers) cmd_containers "${2:-}" ;;
  functions) cmd_functions "${2:-}" ;;
  janitor) cmd_janitor ;;
  base) cmd_base "${2:-}" ;;
  project) cmd_project "${2:-}" ;;
  signin) cmd_signin "${2:-}" "${3:-}" ;;
  imagebuilder) cmd_imagebuilder "${2:-}" ;;
  ssm-check) cmd_ssm_check ;;
  unlock) [ "$(stack_status)" = "NONE" ] || die "Stack $STACK still exists. Run 'down'."; free_lock; echo "Lab $LAB is free. (Use it only when no 'up' of this lab still runs.)" ;;
  *) sed -n '2,41p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
