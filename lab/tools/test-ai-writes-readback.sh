#!/bin/bash
# Goal B2 (#455): lab/tools/ai-writes-readback.py reads CloudTrail in BOTH ap-southeast-1 and us-east-1, against a fake command, with no AWS call. Part of ./ci.sh.
# Safety rule guarded: "the AI path writes nothing" must not read 0 only because the lookup was made in the wrong region. IAM and STS writes are recorded in
# us-east-1, so a write by a reader role that exists only there must fail the check (exit 1), and the answer must say which regions were read.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
W0=2026-01-01T00:00:00Z; W1=2026-01-01T00:10:00Z; R0=2025-12-31T00:00:00Z   # the AI window, and the start of the whole run
cat > "$T/fake" <<'FAKE'
#!/bin/bash
# the answer is a file named by the region and the start time asked for; no file means no event
region=""; start=""
while [ $# -gt 0 ]; do case "$1" in --region) region="$2";; --start-time) start="$2";; esac; shift; done
echo "$region" >> "$DF_FAKE/regions.log"
if [ -f "$DF_FAKE/ev-$region-$start.json" ]; then cat "$DF_FAKE/ev-$region-$start.json"; else echo '{"Events":[]}'; fi
FAKE
chmod +x "$T/fake"
ev() { # <event id> <event name> <role> <session>
  python3 -c 'import json,sys; i,n,r,s=sys.argv[1:5]; print(json.dumps({"Events":[{"CloudTrailEvent":json.dumps({"eventID":i,"eventName":n,"userIdentity":{"arn":"arn:aws:sts::000000000000:assumed-role/%s/%s"%(r,s)}})}]}))' "$@"
}
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
echo "fake-reader-role" > "$T/roles.txt"
run() { : > "$T/regions.log"; DF_AWS_COMMAND="$T/fake" DF_TRAIL_WAIT=0 DF_TRAIL_LAG=0 DF_FAKE="$T" python3 -I "$HERE/ai-writes-readback.py" "$W0" "$W1" "$T/roles.txt" "$R0" lab-session $LABARG > "$T/out" 2>&1 && rc=0 || rc=$?; }
LABARG=""

# 1. an IAM write by the reader role is in us-east-1 only: it must fail
ev e1 CreateAccessKey fake-reader-role s1 > "$T/ev-us-east-1-$W0.json"
run; [ "$rc" = 1 ] || fail "a reader write seen only in us-east-1 gave exit $rc (want 1): $(cat "$T/out")"
grep -q "CreateAccessKey" "$T/out" || fail "the write is not named: $(cat "$T/out")"
grep -q "regions read: ap-southeast-1, us-east-1" "$T/out" || fail "the regions read are not printed: $(cat "$T/out")"
ok "a write by a reader role that CloudTrail shows only in us-east-1 fails (exit 1) and the answer names both regions"

# 2. no write in the window, and this lab's bridge session wrote (in us-east-1 only) during the run: pass, with both regions read
/bin/rm -f "$T"/ev-*; ev e4 SendCommand defense-factory-bridge lab-session > "$T/ev-us-east-1-$R0.json"
run; [ "$rc" = 0 ] || fail "an empty window with a control in us-east-1 gave exit $rc (want 0): $(cat "$T/out")"
grep -q "regions read: ap-southeast-1, us-east-1" "$T/out" || fail "the regions read are not printed: $(cat "$T/out")"
sort -u "$T/regions.log" | tr '\n' ' ' | grep -q "^ap-southeast-1 us-east-1 $" || fail "both regions were not asked: $(cat "$T/regions.log")"
ok "an empty window passes only with the control seen, and both regions were asked"

# 3. no write in the window and no control anywhere: no proof (exit 1)
/bin/rm -f "$T"/ev-*
run; [ "$rc" = 1 ] || fail "no control gave exit $rc (want 1): $(cat "$T/out")"
ok "no event anywhere is no proof (exit 1)"

# 4. #449: two kinds of call are left out of the count, and only these. Each one is shown both ways: left out (exit 0, the control is seen)
#    and, changed a little, counted (exit 1).
ev2() { # <event id> <event name> <role> <session> <request parameters, JSON>: one event, written to the window file of ap-southeast-1
  python3 -c 'import json,sys; i,n,r,s,q=sys.argv[1:6]; print(json.dumps({"Events":[{"CloudTrailEvent":json.dumps({"eventID":i,"eventName":n,"requestParameters":json.loads(q),"userIdentity":{"arn":"arn:aws:sts::000000000000:assumed-role/%s/%s"%(r,s)}})}]}))' "$@" > "$T/ev-ap-southeast-1-$W0.json"
}
control() { /bin/rm -f "$T"/ev-*; ev c1 SendCommand defense-factory-bridge lab-session > "$T/ev-us-east-1-$R0.json"; }
left() { # <label> <event name> <role> <params>: left out, so exit 0 and "left out as no change: 1"
  control; ev2 w1 "$2" "$3" bedrock-session "$4"; run
  [ "$rc" = 0 ] && grep -q 'left out as no change: 1' "$T/out" || fail "$1 was not left out (exit $rc): $(cat "$T/out")"
}
counted() { # <label> <event name> <role> <params>: counted, so exit 1 and the call is named
  control; ev2 w1 "$2" "$3" bedrock-session "$4"; run
  [ "$rc" = 1 ] && grep -q "$2" "$T/out" || fail "$1 was not counted (exit $rc): $(cat "$T/out")"
}
LABARG=validator
RT='{"logGroupName":"/aws/bedrock-agentcore/runtimes/harness_x_default_reader","logStreamName":"s"}'
left "a reader's CreateLogStream into /aws/bedrock-agentcore/runtimes/" CreateLogStream fake-reader-role "$RT"
counted "a reader's CreateLogStream into another log group" CreateLogStream fake-reader-role '{"logGroupName":"/aws/lambda/x","logStreamName":"s"}'
counted "a reader's CreateLogStream into a look-alike prefix" CreateLogStream fake-reader-role '{"logGroupName":"/aws/bedrock-agentcore/runtimesX/y","logStreamName":"s"}'
counted "a CreateLogStream by the bridge role, not a reader, even into the runtime prefix" CreateLogStream defense-factory-bridge "$RT"
counted "a reader's CreateLogGroup (only CreateLogStream is left out)" CreateLogGroup fake-reader-role '{"logGroupName":"/aws/bedrock-agentcore/runtimes/x"}'
ok "a reader role's CreateLogStream into /aws/bedrock-agentcore/runtimes/ is left out; into another group, a look-alike prefix, by the bridge role, or as another log call it still counts"

for kind in check-packages scan-oss health scan-now; do
  left "the bridge's SendCommand of this lab's $kind" SendCommand defense-factory-bridge "{\"documentName\":\"defense-factory-lab-validator-$kind\"}"
done
counted "the bridge's SendCommand of update-packages" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-validator-update-packages"}'
counted "the bridge's SendCommand of undo-update" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-validator-undo-update"}'
counted "the bridge's SendCommand of another lab's check document" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-other-check-packages"}'
counted "the bridge's SendCommand of a look-alike document" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-validator-check-packages-x"}'
counted "the bridge's SendCommand with no document" SendCommand defense-factory-bridge '{}'
counted "a reader's SendCommand of this lab's check document" SendCommand fake-reader-role '{"documentName":"defense-factory-lab-validator-check-packages"}'
LABARG=""
counted "the bridge's SendCommand of a check document when no lab name was given" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-validator-check-packages"}'
LABARG="a-b"
counted "the bridge's SendCommand of a check document when the lab name is not a lab name" SendCommand defense-factory-bridge '{"documentName":"defense-factory-lab-a-b-check-packages"}'
LABARG=validator
ok "the bridge's SendCommand of this lab's check documents is left out; update-packages, undo-update, another lab's or a look-alike document, no document, a reader's SendCommand, and a missing or bad lab name still count"

# 5. the two kinds together with a real write: the real write alone decides (exit 1)
control; python3 - "$T" "$W0" <<'PY'
import json, sys
t, w0 = sys.argv[1:3]
arn = lambda r: "arn:aws:sts::000000000000:assumed-role/%s/x" % r
evs = [
  {"eventID": "a", "eventName": "CreateLogStream", "requestParameters": {"logGroupName": "/aws/bedrock-agentcore/runtimes/q"}, "userIdentity": {"arn": arn("fake-reader-role")}},
  {"eventID": "b", "eventName": "SendCommand", "requestParameters": {"documentName": "defense-factory-lab-validator-scan-oss"}, "userIdentity": {"arn": arn("defense-factory-bridge")}},
  {"eventID": "c", "eventName": "PutObject", "requestParameters": {}, "userIdentity": {"arn": arn("fake-reader-role")}},
]
json.dump({"Events": [{"CloudTrailEvent": json.dumps(e)} for e in evs]}, open(f"{t}/ev-ap-southeast-1-{w0}.json", "w"))
PY
run; [ "$rc" = 1 ] && grep -q 'PutObject' "$T/out" && grep -q 'left out as no change: 2' "$T/out" || fail "a real write next to the two left-out kinds was not counted alone (exit $rc): $(cat "$T/out")"
ok "a real write among the two left-out kinds is the only one counted (exit 1, 2 left out)"
