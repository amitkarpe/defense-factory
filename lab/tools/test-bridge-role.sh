#!/bin/bash
# Goal 19 (milestone 5): lab/bridge-role.sh up, started by two labs in the same second, against a fake `aws`. Part of ./ci.sh.
# Before the fix both runs deployed the one shared stack at once, and CloudFormation refused the second change set.
# It proves: the two runs take turns (one lock); only one deploys; the other sees the same template and skips;
# a changed template or an incomplete stack deploys again; a stale lock is taken over; a held lock times out with a reason.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROLE_SH="$(dirname "$HERE")/bridge-role.sh"
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/evidence"
echo 111122223333 > "$T/account"

# The fake aws: it writes every call to calls.log and keeps the stack in stack.txt ("status hash ttl").
# A deploy takes 2 seconds; a second deploy while one runs fails like CloudFormation does (AlreadyExistsException, 254).
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
case "$*" in
  "sts get-caller-identity"*) echo 111122223333 ;;
  "sts assume-role"*) echo AROAFAKE:defense-factory-check ;;
  "cloudformation describe-stacks --stack-name defense-factory-bridge --query Stacks[0].["*)
    [ -s "$DF_FAKE/stack.txt" ] || exit 255; cat "$DF_FAKE/stack.txt" ;;
  "cloudformation describe-stacks --stack-name defense-factory-bridge --query Stacks[0].StackStatus"*)
    [ -s "$DF_FAKE/stack.txt" ] || exit 255; cut -d' ' -f1 "$DF_FAKE/stack.txt" ;;
  "cloudformation deploy "*)
    mkdir "$DF_FAKE/deploying" 2>/dev/null || { echo "An error occurred (AlreadyExistsException) when calling the CreateChangeSet operation" >&2; exit 254; }
    sleep 2
    hash="$(grep -o 'template-hash=[0-9a-f]*' <<< "$*" | cut -d= -f2)"; ttl="$(grep -o ' TTL=[0-9-]*' <<< "$*" | cut -d= -f2)"
    echo "UPDATE_COMPLETE $hash $ttl" > "$DF_FAKE/stack.txt"; echo deployed >> "$DF_FAKE/deploys.log"
    rmdir "$DF_FAKE/deploying" ;;
  *) ;;
esac
FAKE
chmod +x "$T/bin/aws"

run() { # bridge-role.sh with the fake aws, the test's own lock and evidence folder
  env -u BASH_ENV ${FAKE_ENV:+"$FAKE_ENV"} PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_ACCOUNT_FILE="$T/account" \
    DF_LAB_EVIDENCE_DIR="$T/evidence" DF_BRIDGE_LOCK="$T/locks/bridge-role.lock" bash "$ROLE_SH" "$@"
}
reset() { /bin/rm -f "$T/stack.txt" "$T/deploys.log"; : > "$T/calls.log"; echo -n > "$T/deploys.log"; [ -z "${1:-}" ] || echo "$1" > "$T/stack.txt"; }
deploys() { wc -l < "$T/deploys.log" | tr -d ' '; }
fail() { echo "FAIL: $*" >&2; echo "--- calls:" >&2; cat "$T/calls.log" >&2; exit 1; }
ok() { echo "ok - $*"; }
# The hash covers the template and DenyAi (lab/bridge-role.sh); these runs are a lab with the AI on, so DenyAi=no.
HASH="$({ cat "$(dirname "$HERE")/bridge-role.yaml"; echo "DenyAi=no"; } | { shasum -a 256 2>/dev/null || sha256sum; } | cut -c1-16)"
FAR="2099-01-01"

# 1. Two runs in the same second, with no stack yet: both end well, one deploy, no AlreadyExistsException.
reset
run up > "$T/a.out" 2>&1 & a=$!
run up > "$T/b.out" 2>&1 & b=$!
wait "$a" || fail "the first run failed: $(cat "$T/a.out")"
wait "$b" || fail "the second run failed: $(cat "$T/b.out")"
[ "$(deploys)" = 1 ] || fail "deploys: $(deploys), expected 1"
! grep -q AlreadyExists "$T/a.out" "$T/b.out" || fail "a change set clashed"
grep -q "deploy skipped" "$T/evidence/record.log" || fail "the second run did not skip: $(cat "$T/evidence/record.log")"
[ ! -e "$T/locks/bridge-role.lock" ] || fail "the lock was left behind"
ok "two runs in the same second take turns: one deploy, the other skips, both end well, the lock is freed"

# 2. Same template, complete, review date far away: no deploy. A changed template, a rolled-back stack or a close review date deploys.
reset "UPDATE_COMPLETE $HASH $FAR"; run up > /dev/null 2>&1 || fail "up failed"; [ "$(deploys)" = 0 ] || fail "deployed the same template again"
grep "cloudformation deploy" "$T/calls.log" && fail "a deploy call was made"
for state in "UPDATE_COMPLETE 0000000000000000 $FAR" "UPDATE_ROLLBACK_COMPLETE $HASH $FAR" "CREATE_COMPLETE $HASH 2020-01-01" "CREATE_COMPLETE None None"; do
  reset "$state"; run up > /dev/null 2>&1 || fail "up failed for: $state"; [ "$(deploys)" = 1 ] || fail "no deploy for: $state"
done
grep -q -- "template-hash=$HASH" "$T/calls.log" || fail "the deploy does not tag the template hash"
ok "a complete stack with this template is not deployed again; another template, a rolled-back stack, a near review date or no hash tag is"

# 3. A lock left by a process that is gone is taken over.
reset "UPDATE_COMPLETE $HASH $FAR"
mkdir -p "$T/locks/bridge-role.lock"; echo "999999 $(date +%s)" > "$T/locks/bridge-role.lock/owner"
run up > "$T/a.out" 2>&1 || fail "a stale lock blocked up: $(cat "$T/a.out")"
grep -q "stale lock (process 999999) was removed" "$T/evidence/record.log" || fail "the stale lock was not named"
ok "a lock whose process is gone is taken over and named in the record"

# 4. A lock held by a live process: after the wait, up stops with a reason and deploys nothing.
reset
sleep 30 & holder=$!
mkdir -p "$T/locks/bridge-role.lock"; echo "$holder $(date +%s)" > "$T/locks/bridge-role.lock/owner"
if FAKE_ENV="DF_BRIDGE_LOCK_WAIT=2" run up > "$T/a.out" 2>&1; then kill "$holder"; fail "up ran past a held lock"; fi
{ kill "$holder"; wait "$holder"; } 2>/dev/null || true
grep -q "Another bridge-role up still runs" "$T/a.out" || fail "the timeout gives no reason: $(cat "$T/a.out")"
[ "$(deploys)" = 0 ] || fail "deployed past a held lock"
[ -e "$T/locks/bridge-role.lock/owner" ] || fail "the other run's lock was removed"
ok "a lock held by a live run: up waits, then stops with a reason, deploys nothing, and leaves that lock alone"

echo "bridge-role.sh with a fake aws: all checks passed"
