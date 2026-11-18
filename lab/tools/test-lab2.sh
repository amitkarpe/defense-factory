#!/bin/bash
# Lab 2, milestone 2 (Issue #475): the code side of "lab 2", against a fake `aws`. No AWS call. Part of ./ci.sh.
# It proves: lab2 is a row in lab/labs.json (ports only, AI off, every other lab AI on); an AI-off lab makes no Bedrock or AgentCore
# call (the bridge, agent.sh, kb.sh); its role template denies both; the nightly reaper (aws-factory pattern) deletes lab 2 only, saves first,
# and prints no account number or ARN; the workflow file is kept out of .github/workflows and runs at 23:00 SGT. No account, profile or ARN is in these files.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
ROOT="$(dirname "$LAB_DIR")"
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/evidence"
# A made-up number, built here so that no 12-digit number is written in a file (the leak check at the end looks for them).
export DF_FAKE_ACCT; DF_FAKE_ACCT="$(printf '%s%s' 99998 8887777)"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# The fake aws: it writes each call to calls.log, answers an empty list, and gives the account of the fake sign-in.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
case "$*" in
  "sts get-caller-identity"*) echo "$DF_FAKE_ACCT" ;;
  "sts assume-role"*) echo AROAFAKE:defense-factory-check ;;
  "cloudformation describe-stacks"*) exit 255 ;;
  *) echo '[]' ;;
esac
FAKE
chmod +x "$T/bin/aws"
: > "$T/calls.log"
reset() { : > "$T/calls.log"; }
calls() { wc -l < "$T/calls.log" | tr -d ' '; }

# 1. The row. Ports from the table, AI off for lab2 only.
out="$(DF_LAB_NAME=lab2 node "$LAB_DIR/tools/lab-name.ts" shell)"
grep -q '^LAB=lab2$' <<< "$out" && grep -q '^STACK=defense-factory-lab-lab2$' <<< "$out" && grep -q '^AI=off$' <<< "$out" || fail "lab2 does not resolve with AI off: $out"
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).filter((l) => l !== "lab2").join(" "))' "$LAB_DIR/labs.json"); do
  DF_LAB_NAME="$lab" node "$LAB_DIR/tools/lab-name.ts" shell | grep -q '^AI=on$' || fail "lab $lab does not have the AI on"
done
ok "lab2 is in lab/labs.json with its own ports and the AI off; every other lab has the AI on"

# 2. The bridge. Lab 2: no AWS call at all (not even a sign-in check); the gate and agentProblem() say the AI is off.
reset
res="$(cd "$ROOT" && env DF_LAB_NAME=lab2 DF_FAKE="$T" DF_AWS_COMMAND="$T/bin/aws" DF_BRIDGE_ROLE=off node lab/tools/ai-off-probe.ts)"
[ "$(calls)" = 0 ] || fail "lab2 made an AWS call: $(cat "$T/calls.log")"
node -e 'const r = JSON.parse(process.argv[1]); if (r.aiOff !== true || !/switched off/.test(r.problem) || !/switched off/.test(r.gate)) { console.error(r); process.exit(1); }' "$res" || fail "lab2's bridge does not say the AI is off: $res"
# The same probe in a lab with the AI on must reach AWS (a control: the gate is not a block that always closes).
reset
res="$(cd "$ROOT" && env DF_LAB_NAME=worker1 DF_FAKE="$T" DF_AWS_COMMAND="$T/bin/aws" DF_BRIDGE_ROLE=off node lab/tools/ai-off-probe.ts)"
grep -q 'bedrock-agentcore-control list-harnesses' "$T/calls.log" || fail "worker1 did not reach AWS for an AI call: $res"
node -e 'const r = JSON.parse(process.argv[1]); if (r.aiOff !== false) process.exit(1)' "$res" || fail "worker1 has the AI off: $res"
ok "lab 2's bridge makes no AWS call for the AI (agentProblem and aws() both refuse); a lab with the AI on still reaches it"

# 3. The scripts that create or read the AI: agent.sh and kb.sh stop before the first call.
for sh in agent.sh kb.sh; do
  reset
  set +e; msg="$(env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME=lab2 DF_LAB_EVIDENCE_DIR="$T/evidence" bash "$LAB_DIR/$sh" status 2>&1)"; rc=$?; set -e
  [ "$rc" = 1 ] && grep -q "switched off in lab lab2" <<< "$msg" || fail "$sh in lab2: exit $rc, $msg"
  [ "$(calls)" = 0 ] || fail "$sh in lab2 made an AWS call: $(cat "$T/calls.log")"
done
ok "agent.sh and kb.sh stop in lab 2 at once, with a STOP line and no AWS call"

# 4. The role. The template denies Bedrock and AgentCore for DenyAi=yes only; bridge-role.sh passes it from the lab's row.
# contract: these are the exact words of lab/bridge-role.yaml: one policy, an explicit Deny of both action prefixes on every resource, only under AiOff.
region="$(awk '/!If/{on=1} on{print} /AWS::NoValue/{if(on) exit}' "$LAB_DIR/bridge-role.yaml")"
grep -q 'AiOff' <<< "$region" && grep -q 'Effect: Deny' <<< "$region" && grep -q '"bedrock:\*"' <<< "$region" && grep -q '"bedrock-agentcore:\*"' <<< "$region" \
  && grep -q 'Resource: "\*"' <<< "$region" && ! grep -q 'Effect: Allow' <<< "$region" || fail "the role template has no explicit deny of bedrock and bedrock-agentcore under AiOff: $region"
grep -q 'AiOff: !Equals \[!Ref DenyAi, "yes"\]' "$LAB_DIR/bridge-role.yaml" && grep -q 'Default: "no"' "$LAB_DIR/bridge-role.yaml" || fail "DenyAi is not off by default"
deploy_of() { # <lab>: the deploy call of bridge-role.sh up in that lab
  reset; /bin/rm -rf "$T/locks"; echo "$DF_FAKE_ACCT" > "$T/account"
  env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME="$1" DF_LAB_ACCOUNT_FILE="$T/account" DF_LAB_EVIDENCE_DIR="$T/evidence" \
    DF_BRIDGE_LOCK="$T/locks/bridge-role.lock" bash "$LAB_DIR/bridge-role.sh" up > "$T/up.out" 2>&1 || fail "bridge-role.sh up in $1: $(cat "$T/up.out")"
  grep 'cloudformation deploy' "$T/calls.log"
}
d2="$(deploy_of lab2)"; d1="$(deploy_of worker1)"
grep -q -- '--parameter-overrides DenyAi=yes' <<< "$d2" || fail "lab2's role deploy does not pass DenyAi=yes: $d2"
grep -q -- '--parameter-overrides DenyAi=no' <<< "$d1" || fail "worker1's role deploy does not pass DenyAi=no: $d1"
[ "$(grep -o 'template-hash=[0-9a-f]*' <<< "$d2")" != "$(grep -o 'template-hash=[0-9a-f]*' <<< "$d1")" ] || fail "the template hash does not follow DenyAi"
ok "the role template denies bedrock:* and bedrock-agentcore:* only with DenyAi=yes; lab 2 deploys it with yes, another lab with no, and the hash follows the choice"


# 5. The nightly reaper (lab/tools/lab2-reaper.py, run by lab/nightly-down.sh), against a stateful fake aws. No AWS at all.
# The fake answers EVERY host and disk of its "account" whatever the filter says, so the reaper's own tag check is what is tested.
cat > "$T/rbin-aws.py" <<'FAKE'
#!/usr/bin/env python3
import json, os, sys
st_file = os.environ["DF_FAKE_STATE"]
st = json.load(open(st_file))
a = sys.argv[1:]
open(os.environ["DF_FAKE_LOG"], "a").write("aws " + " ".join(a) + "\n")
def arg(name):
    return a[a.index(name) + 1] if name in a else None
def save():
    json.dump(st, open(st_file, "w"))
if a[:2] == ["sts", "get-caller-identity"]:
    print(st["account"])
elif a[:2] == ["ec2", "describe-instances"]:
    ids = arg("--instance-ids")
    items = [i for i in st["instances"] if ids is None or i["InstanceId"] == ids]
    print(json.dumps({"Reservations": [{"Instances": items}]}))
elif a[:2] == ["ec2", "describe-volumes"]:
    ids = arg("--volume-ids")
    print(json.dumps({"Volumes": [v for v in st["volumes"] if ids is None or v["VolumeId"] == ids]}))
elif a[:2] == ["ec2", "terminate-instances"]:
    iid = arg("--instance-ids")
    if iid == os.environ.get("FAKE_FAIL_ID"):
        print("An error occurred (UnauthorizedOperation): not allowed", file=sys.stderr); sys.exit(254)
    for i in st["instances"]:
        if i["InstanceId"] == iid:
            i["State"]["Name"] = "terminated"
            for v in st["volumes"]:
                if v["Attachments"] and v["Attachments"][0]["InstanceId"] == iid: v["Attachments"] = []
    save(); print("{}")
elif a[:2] == ["ec2", "delete-volume"]:
    vid = arg("--volume-id")
    if vid == os.environ.get("FAKE_FAIL_ID"):
        print("An error occurred (VolumeInUse)", file=sys.stderr); sys.exit(254)
    st["volumes"] = [v for v in st["volumes"] if v["VolumeId"] != vid]
    save(); print("{}")
elif a[:2] == ["ec2", "wait"]:
    pass
else:
    print("fake aws: unexpected call " + " ".join(a), file=sys.stderr); sys.exit(97)
FAKE
mkdir -p "$T/rbin"; cp "$T/rbin-aws.py" "$T/rbin/aws"; chmod +x "$T/rbin/aws"
# The fixture: what is in the account. Ids are short on purpose (no 12-digit run). The profile ARN is built from the fake account.
python3 - "$T/state.json" "$DF_FAKE_ACCT" <<'PY'
import json, sys
acct = sys.argv[2]
def inst(i, state, tg): return {"InstanceId": i, "State": {"Name": state}, "Tags": tg, "IamInstanceProfile": {"Arn": f"arn:aws:iam::{acct}:instance-profile/x"}}
own = {"project": "defense-factory", "Lab": "lab2"}
def T(extra=None, **o): return [{"Key": k, "Value": v} for k, v in {**own, **o, **(extra or {})}.items()]
def vol(i, size, attach, tg): return {"VolumeId": i, "State": "in-use" if attach else "available", "Size": size, "Attachments": [{"InstanceId": attach}] if attach else [], "Tags": tg}
json.dump({"account": acct,
  "instances": [
    inst("i-cand1", "running", T(Name="lab2-a")), inst("i-cand2", "stopped", T(Name="lab2-b")),
    inst("i-held", "running", T(Name="lab2-held")),
    inst("i-prot1", "running", T(Name="lab2-keep", protect="yes")), inst("i-prot2", "running", T(Name="lab2-keep2", TTL="keep")),
    inst("i-gone", "terminated", T(Name="lab2-old")),
    inst("i-w1", "running", [{"Key": "project", "Value": "defense-factory"}, {"Key": "Lab", "Value": "worker1"}, {"Key": "Name", "Value": "worker1-a"}]),
    inst("i-nolab", "running", [{"Key": "project", "Value": "defense-factory"}, {"Key": "Name", "Value": "old-no-lab-tag"}]),
    inst("i-other", "running", [{"Key": "project", "Value": "aws-factory"}, {"Key": "Lab", "Value": "lab2"}, {"Key": "Name", "Value": "someone-elses"}]),
    inst("i-image", "running", [{"Key": "Name", "Value": "existing-server"}])],
  "volumes": [
    vol("v-free", 8, None, T(Name="lab2-disk")), vol("v-prot", 8, None, T(Name="lab2-prot", **{"do-not-delete": "1"})),
    vol("v-heldby", 8, "i-held", T(Name="lab2-held-disk")), vol("v-attached", 8, "i-prot1", T(Name="lab2-attached")),
    vol("v-w1", 8, None, [{"Key": "project", "Value": "defense-factory"}, {"Key": "Lab", "Value": "worker1"}]),
    vol("v-plain", 8, None, [{"Key": "Name", "Value": "existing-disk"}])]}, open(sys.argv[1], "w"))
PY
rr() { # <mode> [env]...: run the nightly wrapper against a fresh copy of the fixture
  local mode="$1"; shift
  env -u BASH_ENV PATH="$T/rbin:$PATH" DF_FAKE_STATE="$T/state.json" DF_FAKE_LOG="$T/rcalls.log" DF_LAB2_ACCOUNT="$DF_FAKE_ACCT" DF_LAB2_SAVE="$T/save" "$@" bash "$LAB_DIR/nightly-down.sh" "$mode"
}
fresh() { python3 - "$T" <<'PY'
import json, sys
t = sys.argv[1]
json.dump(json.load(open(t + "/state.orig.json")), open(t + "/state.json", "w"))
PY
  : > "$T/rcalls.log"; /bin/rm -rf "$T/save"
}
cp "$T/state.json" "$T/state.orig.json"
# 5a. report: lists lab 2 only, changes nothing, and never prints an account number or an ARN.
fresh; rr report > "$T/r.out" 2>&1 || fail "report failed: $(cat "$T/r.out")"
! grep -qE 'terminate-instances|delete-volume' "$T/rcalls.log" || fail "report changed something: $(cat "$T/rcalls.log")"
grep -q 'Name=tag:project,Values=defense-factory' "$T/rcalls.log" && grep -q 'Name=tag:Lab,Values=lab2' "$T/rcalls.log" || fail "the reads do not filter on both tags: $(cat "$T/rcalls.log")"
python3 - "$T/r.out" <<'PY' || fail "the report is not what lab 2 owns: $(cat "$T/r.out")"
import json, sys
t = open(sys.argv[1]).read()
r = json.loads(t[t.index("{"):t.rindex("}") + 1])
d = {x["id"]: x["decision"] for x in r["rows"]}
assert d == {"i-cand1": "cleanup-candidate", "i-cand2": "cleanup-candidate", "i-held": "cleanup-candidate", "i-prot1": "retain-protected", "i-prot2": "retain-protected",
             "v-free": "cleanup-candidate", "v-prot": "retain-protected"}, d   # not listed: terminated, another lab, no Lab tag, another project, an attached disk, a plain server or disk
PY
! grep -qE '[0-9]{12}|arn:' "$T/r.out" || fail "the report shows an account number or an ARN"
ok "report lists only hosts and disks with both tags (protected ones retained; another lab, no Lab tag, another project and plain items left out), asks with both tag filters, changes nothing, prints no account number or ARN"
# 5b. delete: the candidates go (a host first, then the disk it held), each saved first; protected and foreign items stay; the read-back is clean.
fresh; rr delete > "$T/d.out" 2>&1 || fail "delete failed: $(cat "$T/d.out")"
python3 - "$T/state.json" <<'PY' || fail "the state after delete is wrong: $(cat "$T/rcalls.log")"
import json, sys
s = json.load(open(sys.argv[1]))
st = {i["InstanceId"]: i["State"]["Name"] for i in s["instances"]}
assert [k for k, v in st.items() if v == "terminated"] == ["i-cand1", "i-cand2", "i-held", "i-gone"], st
assert sorted(v["VolumeId"] for v in s["volumes"]) == ["v-attached", "v-plain", "v-prot", "v-w1"], s["volumes"]
PY
n=$(find "$T/save" -name '*.json' | wc -l | tr -d ' '); [ "$n" = 5 ] || fail "expected 5 saved definitions (3 hosts, 2 disks), found $n"
first_save=$(grep -n 'terminate-instances --instance-ids i-cand1' "$T/rcalls.log" | head -1 | cut -d: -f1); [ -n "$first_save" ] && [ -f "$T/save/$(date -u +%F)/i-cand1.json" ] || fail "the definition of a deleted host was not saved"
! grep -qE '[0-9]{12}|arn:' "$T/d.out" || fail "delete printed an account number or an ARN: $(cat "$T/d.out")"
grep -q 'i-held' "$T/d.out" && grep -q 'v-heldby' "$T/d.out" || fail "the disk that the host held was not deleted in the second pass"
ok "delete removes the 3 hosts and the 2 free disks of lab 2 (a held disk in a second pass), saves each definition first, keeps protected and foreign items, reads back clean, prints no account number or ARN"
# 5c. one failed delete does not stop the others, and the run is not green.
fresh; set +e; rr delete FAKE_FAIL_ID=i-cand1 > "$T/d.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q 'UnauthorizedOperation' "$T/d.out" || fail "a failed delete: exit $rc, $(cat "$T/d.out")"
python3 - "$T/state.json" <<'PY' || fail "a failed delete stopped the others"
import json, sys
s = json.load(open(sys.argv[1]))
st = {i["InstanceId"]: i["State"]["Name"] for i in s["instances"]}
assert st["i-cand1"] == "running" and st["i-cand2"] == "terminated" and st["i-held"] == "terminated", st
PY
ok "a delete that fails is reported, the other deletes go on, and the run exits 1"
# 5d. the guards: wrong account, no account, no save place, and no delete on saved files. Each makes no change and prints no number.
fresh; set +e; rr delete DF_LAB2_ACCOUNT="$(printf '%s%s' 11111 1111111)" > "$T/g.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q 'not the account of lab 2' "$T/g.out" && ! grep -qE 'describe|terminate|delete-volume' "$T/rcalls.log" && ! grep -qE '[0-9]{12}' "$T/g.out" || fail "another account was not refused cleanly: exit $rc, $(cat "$T/g.out")"
fresh; set +e; rr delete DF_LAB2_ACCOUNT= > "$T/g.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q 'DF_LAB2_ACCOUNT is not set' "$T/g.out" && [ ! -s "$T/rcalls.log" ] || fail "no account was not refused: exit $rc, $(cat "$T/g.out")"
fresh; set +e; rr delete DF_LAB2_SAVE= > "$T/g.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q 'DF_LAB2_SAVE is not set' "$T/g.out" && ! grep -qE 'terminate|delete-volume' "$T/rcalls.log" || fail "no save place was not refused: exit $rc, $(cat "$T/g.out")"
mkdir -p "$T/raw"; python3 -c 'import json,sys; s=json.load(open(sys.argv[1])); json.dump({"Reservations":[{"Instances":s["instances"]}]}, open(sys.argv[2]+"/instances.json","w")); json.dump({"Volumes":s["volumes"]}, open(sys.argv[2]+"/volumes.json","w"))' "$T/state.orig.json" "$T/raw"
python3 "$LAB_DIR/tools/lab2-reaper.py" report --raw "$T/raw" | grep -q '"i-cand1"\|"id": "i-cand1"' || fail "report --raw does not read saved files"
set +e; python3 "$LAB_DIR/tools/lab2-reaper.py" delete --raw "$T/raw" > "$T/g.out" 2>&1; rc=$?; set -e
[ "$rc" != 0 ] && grep -q 'never works on saved files' "$T/g.out" || fail "delete --raw was not refused"
ok "the reaper stops for another account, no account or no save place before any change, and never deletes from saved files"

# 6. The workflow file is kept out of .github/workflows (so it cannot run), runs at 23:00 SGT, and takes everything private from variables.
wf="$LAB_DIR/workflows/lab2-nightly-down.yml"
[ ! -e "$ROOT/.github/workflows/lab2-nightly-down.yml" ] || fail "the lab 2 workflow is in .github/workflows: it would run"
# contract: the cron line is the exact schedule, 15:00 UTC = 23:00 SGT, and the role, account and bucket come only from variables.
grep -q 'cron: "0 15 \* \* \*"' "$wf" && grep -q 'vars.LAB2_ROLE_ARN' "$wf" && grep -q 'vars.LAB2_ACCOUNT' "$wf" && grep -q 'vars.LAB2_SAVE_S3' "$wf" && grep -q 'nightly-down.sh delete' "$wf" || fail "the workflow is not the 23:00 SGT job over variables"
ok "the nightly workflow is a file outside .github/workflows (it cannot run), cron 15:00 UTC = 23:00 SGT, with role, account and save place from variables"

# 7. The words of lab 2 stay generic: no account number (12 digits) and no ARN with an account in the files of this milestone.
for f in labs.json nightly-down.sh tools/lab2-reaper.py workflows/lab2-nightly-down.yml bridge-role.yaml bridge-role.sh tools/ai-off-probe.ts; do
  ! grep -qE '[0-9]{12}|arn:aws[a-z-]*:[a-z0-9-]*:[a-z0-9-]*:[0-9]' "$LAB_DIR/$f" || fail "$f has an account number or an ARN with an account"
done
ok "no account number or ARN with an account in the files of lab 2"
echo "lab 2 (code only) with a fake aws: all checks passed"
