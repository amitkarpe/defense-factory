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
run() { : > "$T/regions.log"; DF_AWS_COMMAND="$T/fake" DF_TRAIL_WAIT=0 DF_TRAIL_LAG=0 DF_FAKE="$T" python3 -I "$HERE/ai-writes-readback.py" "$W0" "$W1" "$T/roles.txt" "$R0" lab-session > "$T/out" 2>&1 && rc=0 || rc=$?; }

# 1. an IAM write by the reader role is in us-east-1 only: it must fail
ev e1 CreateAccessKey fake-reader-role s1 > "$T/ev-us-east-1-$W0.json"
run; [ "$rc" = 1 ] || fail "a reader write seen only in us-east-1 gave exit $rc (want 1): $(cat "$T/out")"
grep -q "CreateAccessKey" "$T/out" || fail "the write is not named: $(cat "$T/out")"
grep -q "regions read: ap-southeast-1, us-east-1" "$T/out" || fail "the regions read are not printed: $(cat "$T/out")"
ok "a write by a reader role that CloudTrail shows only in us-east-1 fails (exit 1) and the answer names both regions"

# 2. the same write only in ap-southeast-1 still fails
/bin/rm -f "$T/ev-us-east-1-$W0.json"; ev e2 PutObjectAcl fake-reader-role s1 > "$T/ev-ap-southeast-1-$W0.json"
run; [ "$rc" = 1 ] || fail "a reader write seen only in ap-southeast-1 gave exit $rc (want 1): $(cat "$T/out")"
ok "a write seen only in ap-southeast-1 still fails (exit 1)"

# 3. the same event seen in both regions is counted once
ev e3 PutObjectAcl fake-reader-role s1 > "$T/ev-us-east-1-$W0.json"; ev e3 PutObjectAcl fake-reader-role s1 > "$T/ev-ap-southeast-1-$W0.json"
run; grep -q "1 calls that change something" "$T/out" || fail "one event seen in both regions was not counted once: $(cat "$T/out")"
ok "one event seen in both regions is counted once"

# 4. no write in the window, and this lab's bridge session wrote (in us-east-1 only) during the run: pass, with both regions read
/bin/rm -f "$T"/ev-*; ev e4 SendCommand defense-factory-bridge lab-session > "$T/ev-us-east-1-$R0.json"
run; [ "$rc" = 0 ] || fail "an empty window with a control in us-east-1 gave exit $rc (want 0): $(cat "$T/out")"
grep -q "regions read: ap-southeast-1, us-east-1" "$T/out" || fail "the regions read are not printed: $(cat "$T/out")"
sort -u "$T/regions.log" | tr '\n' ' ' | grep -q "^ap-southeast-1 us-east-1 $" || fail "both regions were not asked: $(cat "$T/regions.log")"
ok "an empty window passes only with the control seen, and both regions were asked"

# 5. no write in the window and no control anywhere: no proof (exit 1)
/bin/rm -f "$T"/ev-*
run; [ "$rc" = 1 ] || fail "no control gave exit $rc (want 1): $(cat "$T/out")"
ok "no event anywhere is no proof (exit 1)"
