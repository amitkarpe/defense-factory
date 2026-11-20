#!/bin/bash
# Defense Factory: a read-only preflight for one lab account, run before every real run (lab/scan-fix.sh --run and lab/two-accounts.sh do it).
# It lists EVERY gap at once, so a run never fails one missing piece at a time (Goal D, #172: two runs failed at the amit account, each on a different piece).
#
#   lab/preflight.sh                  The account of the environment: DF_LAB_PROFILE (default lab), DF_LAB_ACCOUNT_FILE, DF_LAB_NAME, and the same
#                                     DF_LAB_VPC_NAME / DF_LAB_SUBNET_NAME / DF_LAB_INSTANCE_PROFILE / DF_LAB_IMAGE_NAME that lab/lab.sh reads.
#   DF_PREFLIGHT_NEW_STACK=1            An existing stack of this lab is a gap (a run that must end with none).
#   Exit 0: no gap. Exit 1: at least one GAP line. A line "not checked" is a read this profile may not make: it is shown, and it is not a gap.
#
# Read-only: describe, get, list, validate-template and nothing else. It prints names, counts and OK/GAP lines, never an account number or an id.
set -uo pipefail

export AWS_PROFILE="${DF_LAB_PROFILE:-lab}"
export AWS_REGION="${DF_LAB_REGION:-ap-southeast-1}"
export AWS_DEFAULT_REGION="$AWS_REGION" AWS_PAGER=""
HERE="$(cd "$(dirname "$0")" && pwd)"

LAB_NAMES="$(node "$HERE/tools/lab-name.ts" shell)" || { echo "STOP: no such lab name." >&2; exit 2; }
eval "$LAB_NAMES"
VPC_NAME="${DF_LAB_VPC_NAME:-default}"
SUBNET_NAME="${DF_LAB_SUBNET_NAME:-public}"
INSTANCE_PROFILE="${DF_LAB_INSTANCE_PROFILE:-defense-factory-lab-ssm}"
IMAGE_NAME="${DF_LAB_IMAGE_NAME:-al2023-ami-2023.7.20250512.0-kernel-6.1-x86_64}"
ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account}"
SERVERS="${DF_PREFLIGHT_SERVERS:-2}"
SERVER_TYPE="$(sed -n 's/^  InstanceType: .*Default: \([a-z0-9.]*\).*/\1/p' "$HERE/servers.yaml")"

GAPS=0
ok() { echo "OK    $*"; }
gap() { echo "GAP   $*"; GAPS=$((GAPS + 1)); }
skip() { echo "not checked: $*"; }
q() { aws "$@" 2>/dev/null; }

echo "Preflight, lab $LAB (profile $AWS_PROFILE, Region $AWS_REGION), read-only"

# 1. The account: the one on file, and the Region.
if [ "$AWS_REGION" != "ap-southeast-1" ]; then gap "Region is $AWS_REGION; it must be ap-southeast-1."; fi
if [ ! -r "$ACCOUNT_FILE" ]; then gap "no expected account on file ($ACCOUNT_FILE)."
else
  actual="$(q sts get-caller-identity --query Account --output text)"
  if [ -z "$actual" ]; then gap "the identity could not be read (is the profile signed in?)."
  elif [ "$actual" != "$(tr -d '[:space:]' < "$ACCOUNT_FILE")" ]; then gap "this is not the account on file."
  else ok "account is the one on file"; fi
fi
[ "$GAPS" = 0 ] || { echo "PREFLIGHT: $GAPS gap(s). Nothing else was read."; exit 1; }

# 2. The network: the VPC and the subnet that lab.sh will pick, and a public address on start.
if [ "$VPC_NAME" = "default" ]; then
  VPC_ID="$(q ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)"
  SUBNET_ID="$(q ec2 describe-subnets --filters "Name=vpc-id,Values=${VPC_ID:-none}" Name=map-public-ip-on-launch,Values=true --query 'sort_by(Subnets,&AvailabilityZone)[0].SubnetId' --output text)"
else
  VPC_ID="$(q ec2 describe-vpcs --filters "Name=tag:Name,Values=$VPC_NAME" --query 'Vpcs[0].VpcId' --output text)"
  SUBNET_ID="$(q ec2 describe-subnets --filters "Name=vpc-id,Values=${VPC_ID:-none}" "Name=tag:Name,Values=$SUBNET_NAME" --query 'Subnets[0].SubnetId' --output text)"
fi
if [ -z "$VPC_ID" ] || [ "$VPC_ID" = "None" ]; then gap "network '$VPC_NAME' not found (an account with no default network needs DF_LAB_VPC_NAME)."; VPC_ID=""
else ok "network '$VPC_NAME' found"; fi
if [ -n "$VPC_ID" ]; then
  if [ -z "$SUBNET_ID" ] || [ "$SUBNET_ID" = "None" ]; then gap "no usable subnet ('$SUBNET_NAME') in the network."; SUBNET_ID=""
  else ok "subnet found"; fi
fi

# 3. The way out: the subnet's route table (its own, else the main one) sends 0.0.0.0/0 to an internet gateway or a NAT. Servers need it for more than
#    Systems Manager (the scan downloads Trivy from GitHub, dnf upgrade): endpoints alone are not enough. servers.yaml gives every server a public
#    address on start (AssociatePublicIpAddress), so the subnet's own setting does not matter. Codex on PR 529.
if [ -n "$SUBNET_ID" ]; then
  RT="$(q ec2 describe-route-tables --filters "Name=association.subnet-id,Values=$SUBNET_ID" --query 'RouteTables[0].RouteTableId' --output text)"
  if [ -z "$RT" ] || [ "$RT" = "None" ]; then RT="$(q ec2 describe-route-tables --filters "Name=vpc-id,Values=$VPC_ID" Name=association.main,Values=true --query 'RouteTables[0].RouteTableId' --output text)"; fi
  VIA="$(q ec2 describe-route-tables --route-table-ids "$RT" --query "RouteTables[0].Routes[?DestinationCidrBlock=='0.0.0.0/0' && State=='active'].[GatewayId,NatGatewayId]" --output text | tr '\t' ' ')"
  case "$VIA" in
    *igw-*) ok "route out: an internet gateway (servers get a public address from servers.yaml)" ;;
    *nat-*) ok "route out: a NAT gateway" ;;
    *) gap "no route to the internet: no 0.0.0.0/0 route to an internet gateway or a NAT (Systems Manager endpoints alone are not enough: the scan downloads from GitHub)." ;;
  esac
  AZ="$(q ec2 describe-subnets --subnet-ids "$SUBNET_ID" --query 'Subnets[0].AvailabilityZone' --output text)"
  OFFER="$(q ec2 describe-instance-type-offerings --location-type availability-zone --filters "Name=instance-type,Values=$SERVER_TYPE" "Name=location,Values=$AZ" --query 'length(InstanceTypeOfferings)' --output text)"
  if [ "${OFFER:-0}" -ge 1 ]; then ok "the subnet's Availability Zone offers $SERVER_TYPE"; else gap "the subnet's Availability Zone does not offer $SERVER_TYPE."; fi
fi

# 4. The image, and the instance profile with an SSM policy.
IMG="$(q ec2 describe-images --owners amazon --include-deprecated --filters "Name=name,Values=$IMAGE_NAME" --query 'Images[0].ImageId' --output text)"
if [ -n "$IMG" ] && [ "$IMG" != "None" ]; then ok "image $IMAGE_NAME is in the Region"; else gap "image '$IMAGE_NAME' not found in the Region."; fi
ROLE="$(q iam get-instance-profile --instance-profile-name "$INSTANCE_PROFILE" --query 'InstanceProfile.Roles[0].RoleName' --output text)"
if [ -z "$ROLE" ] || [ "$ROLE" = "None" ]; then gap "instance profile '$INSTANCE_PROFILE' not found or has no role (lab/lab.sh base up makes ours, or set DF_LAB_INSTANCE_PROFILE)."
else
  POL="$(q iam list-attached-role-policies --role-name "$ROLE" --query 'AttachedPolicies[].PolicyName' --output text)"
  case "$POL" in *AmazonSSMManagedInstanceCore*) ok "instance profile '$INSTANCE_PROFILE' has AmazonSSMManagedInstanceCore" ;;
    *) gap "instance profile '$INSTANCE_PROFILE' has no AmazonSSMManagedInstanceCore." ;; esac
fi

# 5. Quotas: Running On-Demand Standard vCPUs (L-1216C47A) against what runs now (in this Region, all stacks) and what the servers need.
VCPU="$(q ec2 describe-instance-types --instance-types "$SERVER_TYPE" --query 'InstanceTypes[0].VCpuInfo.DefaultVCpus' --output text)"
QUOTA="$(q service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A --query 'Quota.Value' --output text)"
if [ -z "$QUOTA" ] || [ "$QUOTA" = "None" ] || [ -z "$VCPU" ] || [ "$VCPU" = "None" ]; then skip "the vCPU quota (service-quotas or the instance type could not be read)."
else
  # Only what this quota counts (the same filter as lab/lab.sh): On-Demand (not Spot) instances of the Standard families A, C, D, H, I, M, R, T, Z, in vCPUs (cores x threads).
  USED="$(q ec2 describe-instances --filters Name=instance-state-name,Values=pending,running \
    --query 'Reservations[].Instances[]|[?InstanceLifecycle!=`"spot"` && (starts_with(InstanceType, `"a"`) || starts_with(InstanceType, `"c"`) || starts_with(InstanceType, `"d"`) || starts_with(InstanceType, `"h"`) || starts_with(InstanceType, `"i"`) || starts_with(InstanceType, `"m"`) || starts_with(InstanceType, `"r"`) || starts_with(InstanceType, `"t"`) || starts_with(InstanceType, `"z"`)) && !starts_with(InstanceType, `"mac"`) && !starts_with(InstanceType, `"inf"`) && !starts_with(InstanceType, `"dl"`) && !starts_with(InstanceType, `"hpc"`) && !starts_with(InstanceType, `"trn"`)].CpuOptions.[CoreCount,ThreadsPerCore]' --output text | awk '{ n += $1 * $2 } END { print n + 0 }')"
  USED="${USED:-0}"
  NEED=$((VCPU * SERVERS)); LEFT=$(( ${QUOTA%.*} - USED ))
  if [ "$LEFT" -ge "$NEED" ]; then ok "vCPU quota: about $LEFT free, $NEED needed"; else gap "vCPU quota: about $LEFT free, $NEED needed."; fi
fi

# 6. The stack of this lab: scan-fix.sh reuses one that is there and leaves it, but a run that must end with "no stack" (DF_PREFLIGHT_NEW_STACK=1, lab/two-accounts.sh)
#    needs it absent. And the lab's ports are free.
ST="$(q cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text)"
if [ -z "$ST" ] || [ "$ST" = "None" ]; then ok "stack $STACK does not exist yet"
elif [ "${DF_PREFLIGHT_NEW_STACK:-}" = 1 ]; then gap "stack $STACK is already there ($ST): this run must make its own and end with none."
else ok "stack $STACK is already there ($ST): the run reuses it and leaves it"; fi
for port in "$PAGE_PORT" "$BRIDGE_PORT" "$((PAGE_PORT + 7))" "$((PAGE_PORT + 8))"; do
  if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$port/"; then gap "port $port is in use on this Mac."; fi
done

# 7. The template is valid and the profile may create stacks (validate-template makes nothing).
if aws cloudformation validate-template --template-body "file://$HERE/servers.yaml" > /dev/null 2>&1; then ok "servers.yaml is accepted by CloudFormation"; else gap "CloudFormation did not accept servers.yaml (a permission, or the template)."; fi

if [ "$GAPS" = 0 ]; then echo "PREFLIGHT: no gap."; exit 0; fi
echo "PREFLIGHT: $GAPS gap(s). Fix them all, then run once."; exit 1
