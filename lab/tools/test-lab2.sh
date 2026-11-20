#!/bin/bash
# Lab 2, milestone 2 (Issue #475): the code side of "lab 2", against a fake `aws`. No AWS call. Part of ./ci.sh.
# It proves: lab2 is a row in lab/labs.json (ports only, AI off, every other lab AI on); an AI-off lab makes no Bedrock or AgentCore
# call (the bridge, agent.sh, kb.sh); its role template denies both; the nightly reaper (aws-factory pattern) deletes lab 2 only, saves first,
# and prints no account number or ARN; nightly-down.sh reaches AWS only by `gh workflow run aws.yml` with a fixed payload (a fake gh here);
# the launchd file names 23:00 and the delete mode. No account, profile or ARN is in these files.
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
  "cloudformation describe-stacks"*Parameters*) [ -n "${FAKE_STACK_DENY:-}" ] && echo "$FAKE_STACK_DENY" || exit 255 ;;
  "cloudformation describe-stacks"*) [ -n "${FAKE_STACK_DENY:-}" ] && echo CREATE_COMPLETE || exit 255 ;;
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
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).filter((l) => l !== "lab2" && l !== "amit").join(" "))' "$LAB_DIR/labs.json"); do
  DF_LAB_NAME="$lab" node "$LAB_DIR/tools/lab-name.ts" shell | grep -q '^AI=on$' || fail "lab $lab does not have the AI on"
done
DF_LAB_NAME=amit node "$LAB_DIR/tools/lab-name.ts" shell | grep -q '^AI=off$' || fail "lab amit does not have the AI off"
ok "lab2 and amit are in lab/labs.json with their own ports and the AI off; every other lab has the AI on"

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

# 2b. A direct provider (Issue #474): lab 2 makes no outbound call to it either, key or no key. The control: lab worker1 with the same key does reach fetch.
res="$(cd "$ROOT" && env DF_LAB_NAME=lab2 DF_AI_PROVIDER=openai OPENAI_API_KEY=not-a-real-key DF_BRIDGE_ROLE=off node lab/tools/ai-off-direct-probe.ts)"
node -e 'const r = JSON.parse(process.argv[1]); if (r.fetches !== 0 || !/switched off/.test(r.error) || !/switched off/.test(r.problem)) { console.error(r); process.exit(1); }' "$res" || fail "lab2 called a direct provider, or did not say the AI is off: $res"
res="$(cd "$ROOT" && env DF_LAB_NAME=worker1 DF_AI_PROVIDER=openai OPENAI_API_KEY=not-a-real-key DF_BRIDGE_ROLE=off node lab/tools/ai-off-direct-probe.ts)"
node -e 'const r = JSON.parse(process.argv[1]); if (r.fetches < 1 || r.problem !== "") { console.error(r); process.exit(1); }' "$res" || fail "worker1 with a key did not reach the provider call (the control): $res"
res="$(cd "$ROOT" && env DF_LAB_NAME=worker1 DF_AI_PROVIDER=openai OPENAI_API_KEY=not-a-real-key DF_PROBE_FETCH=refusal DF_BRIDGE_ROLE=off node lab/tools/ai-off-direct-probe.ts 2>/dev/null)"
node -e 'const r = JSON.parse(process.argv[1]); if (r.fetches !== 3 || r.use.tokensIn !== 2700 || r.use.tokensOut !== 90 || !/no usable answer/.test(r.error)) { console.error(r); process.exit(1); }' "$res" || fail "a refusal with usage (3 tries) was not counted in full, or was not rejected: $res"
# contract: HTTP 5xx is asked 3 times in all; 429, 400 and 401 once (a throttled call or a bad key must not spend the daily cap); a 429 says it is rate limiting.
for st in 500 429 401 400; do
  res="$(cd "$ROOT" && env DF_LAB_NAME=worker1 DF_AI_PROVIDER=openai OPENAI_API_KEY=not-a-real-key DF_PROBE_FETCH=$st DF_BRIDGE_ROLE=off node lab/tools/ai-off-direct-probe.ts 2>/dev/null)"
  want=1; case "$st" in 500) want=3;; esac
  node -e 'const r = JSON.parse(process.argv[1]); if (r.fetches !== Number(process.argv[2])) { console.error(r); process.exit(1); }' "$res" "$want" || fail "a provider HTTP $st was asked $(node -pe 'JSON.parse(process.argv[1]).fetches' "$res") times, expected $want: $res"
  [ "$st" != 429 ] || node -e 'const r = JSON.parse(process.argv[1]); if (!/rate limiting: try again in a minute/.test(r.error)) { console.error(r); process.exit(1); }' "$res" || fail "a provider HTTP 429 did not say it is rate limiting: $res"
done
ok "lab 2 makes no outbound call to a direct provider (a key is set); a lab with the AI on reaches it; a billed refusal still counts its tokens"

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
# One account, one AI mode (review of #478): the stack and the role are shared by every lab in the account, so an up of the other mode stops.
up_in() { # <lab> <deny of the existing stack>: bridge-role.sh up against a stack that already has that DenyAi; returns its exit code
  reset; /bin/rm -rf "$T/locks"; echo "$DF_FAKE_ACCT" > "$T/account"
  env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_FAKE_ACCT="$DF_FAKE_ACCT" FAKE_STACK_DENY="$2" DF_LAB_NAME="$1" DF_LAB_ACCOUNT_FILE="$T/account" DF_LAB_EVIDENCE_DIR="$T/evidence" \
    DF_BRIDGE_LOCK="$T/locks/bridge-role.lock" bash "$LAB_DIR/bridge-role.sh" up > "$T/up.out" 2>&1
}
# contract: the refusal says "one account has one AI mode" (the words of lab/bridge-role.sh); the checks are the exit code and that no deploy call was made.
set +e
up_in lab2 no; rc=$?
[ "$rc" = 1 ] && grep -q 'one account has one AI mode' "$T/up.out" && ! grep -q 'cloudformation deploy' "$T/calls.log" || fail "lab 2 (AI off) changed the role of an account whose role is made with DenyAi=no (exit $rc): $(cat "$T/up.out")"
up_in worker1 yes; rc=$?
[ "$rc" = 1 ] && grep -q 'one account has one AI mode' "$T/up.out" && ! grep -q 'cloudformation deploy' "$T/calls.log" || fail "a lab with the AI on changed the role of an account whose role is made with DenyAi=yes (exit $rc): $(cat "$T/up.out")"
up_in lab2 yes; rc=$?
[ "$rc" = 0 ] || fail "lab 2 up against a role that already denies the AI failed (exit $rc): $(cat "$T/up.out")"
up_in worker1 no; rc=$?
[ "$rc" = 0 ] || fail "worker1 up against a role with DenyAi=no failed (exit $rc): $(cat "$T/up.out")"
set -e
ok "an up of the other AI mode stops before any deploy (one account, one AI mode; the role is shared by every lab in it); the same mode goes on"


# 5. The reaper (lab/tools/lab2-reaper.py), against a stateful fake aws. No AWS at all.
# The fake answers EVERY host and disk of its "account" whatever the filter says, so the reaper's own tag check is what is tested.
mkdir -p "$T/rbin" "$T/s3"
cat > "$T/rbin/aws" <<'FAKE'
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
elif a[:2] == ["s3", "cp"]:
    body = sys.stdin.read()
    if os.environ.get("FAKE_SAVE_FAIL"):
        print("An error occurred (AccessDenied) when calling PutObject", file=sys.stderr); sys.exit(1)
    open(os.environ["DF_FAKE_S3"] + "/" + a[3].replace("/", "_").replace(":", "_"), "w").write(body)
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
chmod +x "$T/rbin/aws"
# The fixture: what is in the account. Ids are short on purpose (no 12-digit run). The profile ARN is built from the fake account.
python3 - "$T/state.orig.json" "$DF_FAKE_ACCT" <<'PY'
import json, sys
acct = sys.argv[2]
def inst(i, state, tg): return {"InstanceId": i, "State": {"Name": state}, "Tags": tg, "IamInstanceProfile": {"Arn": f"arn:aws:iam::{acct}:instance-profile/x"}}
own = {"project": "defense-factory", "Lab": "lab2"}
def T(**o): return [{"Key": k, "Value": v} for k, v in {**own, **o}.items()]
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
# Lab 2's account is bound by the sha256 of its number (a private file on the Mac in real use). Here: the fake account.
ACCT_SHA="$(printf '%s' "$DF_FAKE_ACCT" | { shasum -a 256 2>/dev/null || sha256sum; } | cut -d' ' -f1)"
fresh() { /bin/cp -f "$T/state.orig.json" "$T/state.json"; : > "$T/rcalls.log"; /bin/rm -rf "$T/save" "$T/s3"; mkdir -p "$T/s3"; }
rr() { # <mode> [VAR=value]...: the reaper against the fake aws
  local mode="$1"; shift
  env -u BASH_ENV PATH="$T/rbin:$PATH" DF_FAKE_STATE="$T/state.json" DF_FAKE_LOG="$T/rcalls.log" DF_FAKE_S3="$T/s3" DF_LAB2_SAVE="$T/save" DF_LAB2_ACCOUNT_SHA256="$ACCT_SHA" "$@" python3 "$LAB_DIR/tools/lab2-reaper.py" "$mode"
}
# 5a. report: lists lab 2 only, changes nothing, and never prints an account number or an ARN.
fresh; rr report > "$T/r.out" 2>&1 || fail "report failed: $(cat "$T/r.out")"
! grep -qE 'terminate-instances|delete-volume|s3 cp' "$T/rcalls.log" || fail "report changed something: $(cat "$T/rcalls.log")"
grep -q 'Name=tag:project,Values=defense-factory' "$T/rcalls.log" && grep -q 'Name=tag:Lab,Values=lab2' "$T/rcalls.log" || fail "the reads do not filter on both tags: $(cat "$T/rcalls.log")"
python3 - "$T/r.out" <<'PY' || fail "the report is not what lab 2 owns: $(cat "$T/r.out")"
import json, sys
r = json.load(open(sys.argv[1]))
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
[ -f "$T/save/$(date -u +%F)/i-cand1.json" ] || fail "the definition of a deleted host was not saved"
! grep -qE '[0-9]{12}|arn:' "$T/d.out" || fail "delete printed an account number or an ARN: $(cat "$T/d.out")"
grep -q 'v-heldby' "$T/d.out" || fail "the disk that the host held was not deleted in the second pass"
ok "delete removes the 3 hosts and the 2 free disks of lab 2 (a held disk in a second pass), saves each definition first, keeps protected and foreign items, reads back clean, prints no account number or ARN"
# 5c. the save place: with none given, an s3 prefix built from the caller's own account at run time; the definition is written BEFORE the delete.
fresh; rr delete DF_LAB2_SAVE= > "$T/d.out" 2>&1 || fail "delete with the default save place failed: $(cat "$T/d.out")"
[ "$(ls "$T/s3" | wc -l | tr -d ' ')" = 5 ] && ls "$T/s3" | grep -q "$DF_FAKE_ACCT" && ls "$T/s3" | grep -q 'defense-factory_lab2_deleted' || fail "the default save place is not the account's evidence bucket under defense-factory/lab2/deleted: $(ls "$T/s3")"
save_at=$(grep -n 's3 cp - .*i-cand1.json' "$T/rcalls.log" | head -1 | cut -d: -f1); del_at=$(grep -n 'terminate-instances --instance-ids i-cand1' "$T/rcalls.log" | head -1 | cut -d: -f1)
[ -n "$save_at" ] && [ -n "$del_at" ] && [ "$save_at" -lt "$del_at" ] || fail "the definition was not saved before the delete (save at $save_at, delete at $del_at)"
! grep -qE '[0-9]{12}|arn:' "$T/d.out" || fail "delete printed the bucket or the account"
fresh; set +e; rr delete DF_LAB2_SAVE= FAKE_SAVE_FAIL=1 > "$T/d.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && ! grep -qE 'terminate-instances|delete-volume' "$T/rcalls.log" && grep -q 'AccessDenied' "$T/d.out" || fail "a definition that cannot be saved must stop its delete and fail the run (exit $rc): $(cat "$T/d.out")"
ok "the definition is saved to the account's own evidence bucket (name built at run time) before each delete; when it cannot be saved nothing is deleted and the run fails"
# 5d. one failed delete does not stop the others, and the run is not green.
fresh; set +e; rr delete FAKE_FAIL_ID=i-cand1 > "$T/d.out" 2>&1; rc=$?; set -e
[ "$rc" = 1 ] && grep -q 'UnauthorizedOperation' "$T/d.out" || fail "a failed delete: exit $rc, $(cat "$T/d.out")"
python3 - "$T/state.json" <<'PY' || fail "a failed delete stopped the others"
import json, sys
s = json.load(open(sys.argv[1]))
st = {i["InstanceId"]: i["State"]["Name"] for i in s["instances"]}
assert st["i-cand1"] == "running" and st["i-cand2"] == "terminated" and st["i-held"] == "terminated", st
PY
mkdir -p "$T/raw"; python3 -c 'import json,sys; s=json.load(open(sys.argv[1])); json.dump({"Reservations":[{"Instances":s["instances"]}]}, open(sys.argv[2]+"/instances.json","w")); json.dump({"Volumes":s["volumes"]}, open(sys.argv[2]+"/volumes.json","w"))' "$T/state.orig.json" "$T/raw"
python3 "$LAB_DIR/tools/lab2-reaper.py" report --raw "$T/raw" | grep -q '"id": "i-cand1"' || fail "report --raw does not read saved files"
set +e; python3 "$LAB_DIR/tools/lab2-reaper.py" delete --raw "$T/raw" > "$T/g.out" 2>&1; rc=$?; set -e
[ "$rc" != 0 ] && grep -q 'never works on saved files' "$T/g.out" || fail "delete --raw was not refused"
ok "a delete that fails is reported, the other deletes go on, the run exits 1; delete never works on saved files"

# 5e. the account is bound (review of #478): the run is for lab 2's account only. No hash, a bad one or the hash of another account:
#     nothing is read, saved or deleted, in either mode, and the run fails with a STOP line.
other="$(printf '%s' "not-lab-2" | { shasum -a 256 2>/dev/null || sha256sum; } | cut -d' ' -f1)"
# contract: a refusal starts its line with STOP: (the reaper's own words); the checks that matter are the exit code and that no read or write call was made.
set +e
for m in report delete; do
  for h in "" "abc" "$other"; do
    fresh; rr "$m" DF_LAB2_ACCOUNT_SHA256="$h" > "$T/b.out" 2>&1; rc=$?
    [ "$rc" = 1 ] && grep -q '^STOP:' "$T/b.out" || fail "$m with the account hash '${h:0:6}' did not stop (exit $rc): $(cat "$T/b.out")"
    ! grep -qE 'describe-instances|describe-volumes|terminate-instances|delete-volume|s3 cp' "$T/rcalls.log" || fail "$m with the account hash '${h:0:6}' still touched the account: $(cat "$T/rcalls.log")"
    cmp -s "$T/state.json" "$T/state.orig.json" || fail "$m with the account hash '${h:0:6}' changed the account"
  done
done
set -e
fresh; rr report > "$T/b.out" 2>&1 || fail "report with the right account hash failed: $(cat "$T/b.out")"
ok "the reaper stops before any read or delete, in report and in delete, unless STS shows the account whose sha256 it was given (none, a bad one or another account's hash all stop); the right hash goes on"

# 6. nightly-down.sh (the Mac side): AWS only by `gh workflow run aws.yml` with a fixed payload. A fake gh; nothing is run anywhere.
mkdir -p "$T/gbin"
cat > "$T/gbin/gh" <<'FAKE'
#!/bin/bash
# fake gh: logs the call; answers like the real one for the three calls nightly-down.sh may make
printf '%s\n' "gh $1 $2 $3" >> "$DF_FAKE_GH/gh.log"
case "$1 $2" in
  "workflow run")
    [ -z "${FAKE_GH_FAIL:-}" ] || { echo "HTTP 403: no" >&2; exit 1; }
    printf '%s\n' "$*" > "$DF_FAKE_GH/gh.args"
    for a in "$@"; do case "$a" in run=*) printf '%s' "${a#run=}" > "$DF_FAKE_GH/payload.txt" ;; esac; done
    if [ -n "${FAKE_NO_URL:-}" ]; then echo "Created workflow_dispatch event for aws.yml at main"; else echo "https://github.com/amitkarpe/aws-factory/actions/runs/4242"; fi ;;
  "run list") echo 4242 ;;
  "run view")
    if printf '%s' "$*" | grep -q -- '--log'; then
      tok="$(grep -o 'lab2-[a-z]*-[0-9TZ]*-[0-9]*' "$DF_FAKE_GH/payload.txt" | head -1)"; [ -z "${FAKE_OTHER_TOKEN:-}" ] || tok=lab2-report-other
      echo "run	Run the commands	$tok"
      echo "run	Run the commands	arn:aws:sts::$DF_FAKE_ACCT:assumed-role/agent/gh-1"
      printf '{\n "lab": "lab2",\n "summary": {"cleanup-candidate": 2, "account": "%s"}\n}\n' "$DF_FAKE_ACCT"
    else
      if [ -n "${FAKE_PENDING:-}" ]; then echo "in_progress "; else echo "completed ${FAKE_CONCLUSION:-success}"; fi
    fi ;;
  *) echo "fake gh: unexpected call $*" >&2; exit 97 ;;
esac
FAKE
chmod +x "$T/gbin/gh"
printf '%s  -\n' "$ACCT_SHA" > "$T/acct.sha256"   # the format that `shasum -a 256` prints
nd() { # <mode> [VAR=value]...: nightly-down.sh with the fake gh
  local mode="$1"; shift
  : > "$T/gh.log"
  env -u BASH_ENV PATH="$T/gbin:$PATH" DF_FAKE_GH="$T" DF_FAKE_ACCT="$DF_FAKE_ACCT" DF_NIGHTLY_LOG_DIR="$T/nlogs" DF_NIGHTLY_POLL=0 DF_NIGHTLY_ACCOUNT_SHA_FILE="$T/acct.sha256" "$@" bash "$LAB_DIR/nightly-down.sh" "$mode"
}
payload_ok() { # <mode>: the payload is the fixed template: token echo, the real reaper (compressed), the account hash and the mode word
  python3 - "$T/payload.txt" "$LAB_DIR/tools/lab2-reaper.py" "$1" "$ACCT_SHA" <<'PY'
import base64, gzip, re, sys
lines = open(sys.argv[1]).read().split("\n")
assert lines[0] == "set -euo pipefail", lines[0]
assert re.fullmatch(r"echo lab2-(report|delete)-[0-9TZ]+-[0-9]+", lines[1]), lines[1]
m = re.fullmatch(r"echo ([A-Za-z0-9+/=]+) \| base64 -d \| gunzip > /tmp/lab2-reaper.py", lines[2]); assert m, lines[2]
assert gzip.decompress(base64.b64decode(m.group(1))) == open(sys.argv[2], "rb").read(), "not the reaper of this repository"
assert lines[3] == "DF_LAB2_ACCOUNT_SHA256=" + sys.argv[4] + " python3 /tmp/lab2-reaper.py " + sys.argv[3], lines[3]
assert [l for l in lines[4:] if l] == [], lines[4:]
PY
}
nd report > "$T/n.out" 2>&1 || fail "report mode failed: $(cat "$T/n.out")"
grep -q 'workflow run aws.yml -R amitkarpe/aws-factory --ref main -f run=' "$T/gh.args" && [ "$(grep -c '^gh workflow run' "$T/gh.log")" = 1 ] || fail "report mode did not make exactly one aws.yml call: $(cat "$T/gh.args")"
payload_ok report || fail "the report payload is not the fixed template"
! ls "$T/nlogs/last-good-delete" > /dev/null 2>&1 || fail "report mode wrote the stamp of a good delete"
nd delete > "$T/n.out" 2>&1 || fail "delete mode failed: $(cat "$T/n.out")"
payload_ok delete || fail "the delete payload is not the fixed template"
cat "$T"/nlogs/nightly-down-*.log "$T/n.out" "$T"/nlogs/*.run > "$T/all.txt"
! grep -qE '[0-9]{12}|arn:aws' "$T/all.txt" && grep -q '<arn>' "$T/all.txt" && grep -q '<account>' "$T/all.txt" || fail "the log or the screen shows an account number or an ARN (or the fake was not redacted): $(cat "$T/all.txt")"
[ -s "$T/nlogs/last-good-delete" ] || fail "a good delete run did not write its stamp"
set +e; nd 'delete; rm -rf /' > "$T/n.out" 2>&1; rc=$?; set -e
[ "$rc" = 2 ] && [ ! -s "$T/gh.log" ] || fail "an unknown mode word must stop before any gh call (exit $rc)"
# 6a. no bound account, no run (review of #478): without the hash file the delete would run in whatever account aws.yml signs in to.
# contract: the refusal says "no lab 2 account hash on file" (the words of lab/nightly-down.sh); the checks are the exit code and that no workflow call was made.
for bad in none short; do
  /bin/rm -f "$T/acct.sha256"; [ "$bad" = short ] && echo "abc123" > "$T/acct.sha256"
  set +e; nd delete > "$T/n.out" 2>&1; rc=$?; set -e
  [ "$rc" = 1 ] && grep -q 'no lab 2 account hash on file' "$T/n.out" && ! grep -q '^gh workflow run' "$T/gh.log" || fail "a missing or bad account hash file ($bad) did not stop before the workflow call (exit $rc): $(cat "$T/n.out")"
done
printf '%s  -\n' "$ACCT_SHA" > "$T/acct.sha256"
ok "nightly-down.sh stops before it asks the workflow when the lab 2 account hash file is missing or not 64 hex characters"
ok "nightly-down.sh asks only aws.yml of aws-factory on main, with a payload that is exactly: a token, this repository's reaper (compressed) and the mode word report or delete; any other word stops; the log and screen hold no account number or ARN; only a good delete writes the stamp"
# 6b. the run is checked, not assumed.
set +e
nd delete FAKE_CONCLUSION=failure > "$T/n.out" 2>&1; rc=$?; before=$(cat "$T/nlogs/last-good-delete")
[ "$rc" = 1 ] && grep -q 'FAILED (failure)' "$T/n.out" || { fail "a failed run was not a failure (exit $rc): $(cat "$T/n.out")"; }
nd delete FAKE_PENDING=1 DF_NIGHTLY_POLL=1 DF_NIGHTLY_WAIT_MAX=1 > "$T/n.out" 2>&1; rc=$?
[ "$rc" = 1 ] && grep -q 'did not finish' "$T/n.out" || fail "a run that does not finish was not a failure (exit $rc): $(cat "$T/n.out")"
nd delete FAKE_OTHER_TOKEN=1 > "$T/n.out" 2>&1; rc=$?
[ "$rc" = 1 ] && grep -q "token" "$T/n.out" || fail "a run with another token was accepted (exit $rc): $(cat "$T/n.out")"
nd delete FAKE_GH_FAIL=1 > "$T/n.out" 2>&1; rc=$?
[ "$rc" = 1 ] && grep -q 'could not start' "$T/n.out" && ! grep -q 'run view' "$T/gh.log" || fail "a refused dispatch was not a clean stop (exit $rc): $(cat "$T/n.out")"
nd delete FAKE_NO_URL=1 > "$T/n.out" 2>&1; rc=$?
[ "$rc" = 0 ] && grep -q 'Workflow run 4242' "$T/n.out" || fail "an older gh without the run URL did not fall back to the run list (exit $rc): $(cat "$T/n.out")"
set -e
[ "$(cat "$T/nlogs/last-good-delete")" -ge "$before" ] || fail "the stamp went back"
ok "a failed run, a run that does not finish, a run with another token and a refused dispatch each exit 1 with a reason (and leave the good-run stamp alone); an older gh falls back to the run list"
# 6c. a missed night is loud.
echo $(( $(date +%s) - 30 * 3600 )) > "$T/nlogs/last-good-delete"
nd delete > "$T/n.out" 2>&1 || fail "a late run failed: $(cat "$T/n.out")"
grep -q 'MISSED RUN: the last good nightly delete was 30 hours ago' "$T/n.out" || fail "a night missed for 30 hours was not said: $(cat "$T/n.out")"
nd delete > "$T/n.out" 2>&1 || fail "the run after a good one failed"
! grep -q 'MISSED RUN' "$T/n.out" || fail "a run one minute after a good one says it is missed"
ok "a delete run more than 26 hours after the last good one says MISSED RUN with the hours (then runs anyway); a run right after a good one does not"

# 7. The launchd file: 23:00, the delete mode, and its two placeholders. The file only: nothing here loads it. No workflow file is added to this repository.
python3 - "$LAB_DIR/launchd/lab2-nightly-down.plist" <<'PY' || fail "the launchd file is not a 23:00 job for lab/nightly-down.sh delete"
import plistlib, sys
p = plistlib.load(open(sys.argv[1], "rb"))
when = p["StartCalendarInterval"]
assert (when["Hour"], when["Minute"]) == (23, 0) and set(when) == {"Hour", "Minute"}, when
assert p["ProgramArguments"][-2].endswith("/lab/nightly-down.sh") and p["ProgramArguments"][-2].startswith("__REPO__/") and p["ProgramArguments"][-1] == "delete", p["ProgramArguments"]
assert "lab2" in p["Label"] and p["StandardOutPath"].startswith("__HOME__/"), p
PY
[ ! -e "$ROOT/.github/workflows/lab2-nightly-down.yml" ] && [ ! -e "$LAB_DIR/workflows" ] || fail "a lab 2 workflow file was added: this milestone adds no workflow or OIDC role"
ok "the launchd file runs lab/nightly-down.sh delete at 23:00 and has only the two placeholders (nothing is installed by this check); no workflow file is added"

# 8. The words of lab 2 stay generic: no account number (12 digits) and no ARN with an account in the files of this milestone.
for f in labs.json nightly-down.sh tools/lab2-reaper.py launchd/lab2-nightly-down.plist bridge-role.yaml bridge-role.sh tools/ai-off-probe.ts tools/ai-off-direct-probe.ts; do
  ! grep -qE '[0-9]{12}|arn:aws[a-z-]*:[a-z0-9-]*:[a-z0-9-]*:[0-9]' "$LAB_DIR/$f" || fail "$f has an account number or an ARN with an account"
done
ok "no account number or ARN with an account in the files of lab 2"
echo "lab 2 (code only) with a fake aws and a fake gh: all checks passed"
