#!/bin/bash
# lab/preflight.sh (Goal D, #172), part of ./ci.sh. A fake `aws` and a fake `curl`, no real AWS. It proves: a complete account gives no gap; each missing piece
# (network, route to Systems Manager, instance profile policy, image, quota, an old stack, a busy port, a wrong account) is its own GAP line; and ALL the gaps of a
# bad account are listed in ONE run (the point of the script: a run never fails one missing piece at a time). It prints no account number.
set -uo pipefail
unset BASH_ENV ENV   # a shell start file can put the real aws back first in PATH
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
ACCT="$(printf '%s%s' 99998 8887777)"   # made up, built here: no 12-digit number is written in a file
mkdir -p "$T/bin"
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
a="$*"
case "$a" in
  "sts get-caller-identity"*) echo "${FAKE_ACCT:-$DF_FAKE_ACCT}" ;;
  "ec2 describe-vpcs"*) echo "${FAKE_VPC-vpc-1}" ;;
  "ec2 describe-subnets"*MapPublicIpOnLaunch*) echo "${FAKE_MAPPUB-True}" ;;
  "ec2 describe-subnets"*AvailabilityZone*) echo ap-southeast-1a ;;
  "ec2 describe-subnets"*) echo "${FAKE_SUBNET-subnet-1}" ;;
  "ec2 describe-route-tables"*RouteTableId*) echo rtb-1 ;;
  "ec2 describe-route-tables"*) echo "${FAKE_VIA-igw-1 None}" ;;
  "ec2 describe-vpc-endpoints"*) printf '%s\n' ${FAKE_ENDPOINTS:-} ;;
  "ec2 describe-instance-type-offerings"*) echo 1 ;;
  "ec2 describe-images"*) echo "${FAKE_IMG-ami-1}" ;;
  "iam get-instance-profile"*) echo "${FAKE_ROLE-role-1}" ;;
  "iam list-attached-role-policies"*) echo "${FAKE_POL-AmazonSSMManagedInstanceCore}" ;;
  "ec2 describe-instance-types"*) echo 2 ;;
  "service-quotas"*) echo "${FAKE_QUOTA-100}" ;;
  "ec2 describe-instances"*) printf "%s" "${FAKE_CPUS:-}" ;;
  "cloudformation describe-stacks"*) echo "${FAKE_STACK-None}" ;;
  "cloudformation validate-template"*) exit 0 ;;
  *) echo "UNEXPECTED aws $a" >> "$DF_FAKE/unexpected.log"; echo None ;;
esac
FAKE
cat > "$T/bin/curl" <<'FAKE'
#!/bin/bash
case "$*" in *":${FAKE_BUSY_PORT:-0}/"*) exit 0 ;; esac
exit 7
FAKE
chmod +x "$T/bin/aws" "$T/bin/curl"
printf '%s\n' "$ACCT" > "$T/account"
export DF_FAKE="$T" DF_FAKE_ACCT="$ACCT" PATH="$T/bin:$PATH" DF_LAB_NAME=amit DF_LAB_ACCOUNT_FILE="$T/account" DF_LAB_VPC_NAME=amit-lab AWS_PROFILE=fake

run() { env "$@" bash "$LAB_DIR/preflight.sh" 2>&1; }
gaps() { grep -c '^GAP' <<< "$1" || true; }
expect_gap() {   # <what> <text to find> <env...>
  local what="$1" text="$2"; shift 2
  local out; out="$(run "$@")" && fail "$what: exit 0 with a gap"
  grep -q "^GAP.*$text" <<< "$out" || fail "$what: no GAP line with '$text': $out"
  [ "$(gaps "$out")" = 1 ] || fail "$what: expected exactly 1 gap: $out"
  grep -q "$ACCT" <<< "$out" && fail "$what: printed an account number"
  ok "$what is one GAP line"
}

out="$(run FAKE_X=1)" || fail "a complete account gave a gap: $out"
grep -q 'no gap' <<< "$out" || fail "no 'no gap' line: $out"
grep -q "$ACCT" <<< "$out" && fail "printed an account number"
ok "a complete account: no gap, exit 0, no account number"

expect_gap "a wrong account"           "not the account on file"      FAKE_ACCT=111111111111
expect_gap "no such network"           "not found"                    FAKE_VPC=None
expect_gap "no route to SSM"           "no route to the internet"    FAKE_VIA=
expect_gap "endpoints but no route out" "no route to the internet"    FAKE_VIA= "FAKE_ENDPOINTS=com.amazonaws.ap-southeast-1.ssm com.amazonaws.ap-southeast-1.ssmmessages com.amazonaws.ap-southeast-1.ec2messages"
expect_gap "no SSM policy"             "no AmazonSSMManagedInstanceCore" FAKE_POL=Other
expect_gap "no instance profile"       "instance profile"             FAKE_ROLE=None
expect_gap "no image"                  "image"                        FAKE_IMG=None
expect_gap "no vCPU room"              "vCPU quota"                   FAKE_QUOTA=2
expect_gap "an old stack (new stack needed)" "already there"             FAKE_STACK=CREATE_COMPLETE DF_PREFLIGHT_NEW_STACK=1
expect_gap "a busy port"               "port 4470"                    FAKE_BUSY_PORT=4470

out="$(run FAKE_STACK=CREATE_COMPLETE)" || fail "an old stack is a gap without DF_PREFLIGHT_NEW_STACK: $out"
ok "an existing stack is only a note when the run may reuse it"
out="$(run FAKE_VIA=nat-1\ None)" || fail "a NAT route gave a gap: $out"
ok "a NAT gateway route is accepted"
out="$(run FAKE_MAPPUB=False)" || fail "a subnet with no public address on start gave a gap (servers.yaml sets it): $out"
ok "an internet gateway route is accepted when the subnet's own public-address setting is off"
out="$(run FAKE_CPUS="2 2" FAKE_QUOTA=5)" && fail "4 vCPUs in use, quota 5, 4 needed: should be a gap (cores x threads, not cores)"
out="$(run FAKE_CPUS="2 2" FAKE_QUOTA=8)" || fail "4 in use, quota 8, 4 needed gave a gap: $out"
ok "the vCPUs in use are cores x threads"

out="$(run FAKE_VIA= FAKE_POL=Other FAKE_IMG=None FAKE_QUOTA=2 FAKE_STACK=CREATE_COMPLETE DF_PREFLIGHT_NEW_STACK=1)" && fail "a bad account exited 0"
[ "$(gaps "$out")" = 5 ] || fail "a bad account: expected all 5 gaps in one run: $out"
ok "five different gaps are all listed in ONE run"

[ ! -s "$T/unexpected.log" ] || fail "the preflight made a call the fake did not expect (a write?): $(cat "$T/unexpected.log")"
grep -qE 'aws (ec2 (run-instances|terminate|create|delete)|cloudformation (create|delete|update)|iam (create|put|attach|delete)|ssm send)' "$LAB_DIR/preflight.sh" && fail "preflight.sh has a write call"
echo "Done. preflight tests passed."
