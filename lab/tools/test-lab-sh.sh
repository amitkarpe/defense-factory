#!/bin/bash
# Goal 19 (Issue #73): lab/lab.sh against a fake `aws`, with no AWS call. Part of ./ci.sh.
# It proves: up refuses a 5th lab stack and a second run of one lab name (the lock); up tags the stack Owner, Lab, TTL;
# down and janitor ask only for their own lab's resources; janitor deletes only expired lab stacks of this project.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_SH="$(dirname "$HERE")/lab.sh"
T="$(mktemp -d)"
trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/locks" "$T/evidence"
echo 111122223333 > "$T/account"

# The fake aws: it writes every call to calls.log and answers from stacks.json. Nothing leaves this Mac.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/calls.log"
# Switches of a check: a stack whose delete fails, the legacy stack still there, a stack that fails to create.
[ "$*" != "cloudformation wait stack-delete-complete --stack-name ${DF_FAKE_FAIL_DELETE:-none}" ] || exit 255
[ -z "${DF_FAKE_LEGACY:-}" ] || [ "$*" != "cloudformation describe-stacks --stack-name defense-factory-lab --query Stacks[0].StackStatus --output text" ] || { echo CREATE_COMPLETE; exit 0; }
[ -z "${DF_FAKE_FAIL_CREATE:-}" ] || [ "${*:1:3}" != "cloudformation wait stack-create-complete" ] || exit 255
case "$*" in
  "sts get-caller-identity"*) echo 111122223333 ;;
  "cloudformation describe-stacks --query Stacks[].{name:StackName,status:StackStatus,tags:Tags} --output json") cat "$DF_FAKE/stacks.json" ;;
  "cloudformation describe-stacks --stack-name "*) echo "An error occurred (ValidationError): Stack does not exist" >&2; exit 255 ;;
  "ec2 describe-vpcs"*) echo vpc-0aaaaaaaaaaaaaaa0 ;;
  "ec2 describe-subnets"*) echo subnet-0aaaaaaaaaaaaaaa0 ;;
  "ec2 describe-images --owners amazon"*) echo ami-0aaaaaaaaaaaaaaa0 ;;
  "iam get-instance-profile"*) echo profile ;;
  "s3api list-buckets"*) printf 'defense-factory-fixer-sample-a-111111\tdefense-factory-fixer-sample-b-111111\n' ;;
  "s3api get-bucket-tagging --bucket defense-factory-fixer-sample-a-111111"*) echo 2 ;;
  "s3api get-bucket-tagging --bucket defense-factory-fixer-sample-b-111111"*) echo 1 ;;
  "ecr describe-repositories --repository-names defense-factory-fixer-images --query repositories[0].repositoryName"*) grep -q "ecr delete-repository" "$DF_FAKE/calls.log" && exit 255; echo defense-factory-fixer-images ;;
  "ecr describe-repositories --repository-names defense-factory-fixer-images --query repositories[0].repositoryArn"*) echo arn:aws:ecr:fake:repository/defense-factory-fixer-images ;;
  "ecr list-tags-for-resource"*) echo "${DF_FAKE_REPO_TAGS:-2}" ;;
  *"--query length("*) echo 0 ;;
  *) ;;
esac
FAKE
printf '#!/bin/sh\nexit 0\n' > "$T/bin/sleep"
chmod +x "$T/bin/aws" "$T/bin/sleep"

run() { # run <lab> <command...>: lab.sh with the fake aws, the test's own lock folder and evidence folder
  local lab="$1"; shift
  # BASH_ENV is cleared: a profile that it names could put the real aws first on the PATH again.
  env -u BASH_ENV ${FAKE_ENV:+"$FAKE_ENV"} PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME="$lab" DF_LAB_ACCOUNT_FILE="$T/account" DF_LAB_LOCK_DIR="$T/locks" DF_LAB_EVIDENCE_DIR="$T/evidence" \
    bash "$LAB_SH" "$@"
}
stacks() { echo "$1" > "$T/stacks.json"; : > "$T/calls.log"; }
fail() { echo "FAIL: $*" >&2; echo "--- calls:" >&2; cat "$T/calls.log" >&2; exit 1; }
ok() { echo "ok - $*"; }
st() { echo "{\"name\":\"$1\",\"status\":\"${3:-CREATE_COMPLETE}\",\"tags\":[{\"Key\":\"project\",\"Value\":\"defense-factory\"},{\"Key\":\"TTL\",\"Value\":\"$2\"}]}"; }
PAST="2020-01-01T00:00:00Z" FUTURE="2099-01-01T00:00:00Z"

# 1. A 5th lab stack is refused, before anything is created.
stacks "[$(st defense-factory-lab-worker1 $FUTURE),$(st defense-factory-lab-validator $FUTURE),$(st defense-factory-lab-fixer $FUTURE),$(st defense-factory-lab $FUTURE)]"
if out="$(run main up 2>&1)"; then fail "up of a 5th lab stack did not stop"; fi
grep -q "already holds 4 lab stacks" <<< "$out" || fail "the refusal does not say why: $out"
! grep -q "create-stack" "$T/calls.log" || fail "a 5th stack was created"
[ ! -e "$T/locks/main.lock" ] || fail "a refused up left a lock"
ok "up refuses a 5th lab stack and creates nothing"

# 2. Up of a free lab: its own stack name, the tags Owner, Lab and TTL, and its own lock.
stacks "[$(st defense-factory-lab-worker1 $FUTURE)]"
run fixer up > /dev/null 2>&1 || fail "up of the lab fixer did not run"
grep "create-stack" "$T/calls.log" | grep -q -- "--stack-name defense-factory-lab-fixer " || fail "up did not create defense-factory-lab-fixer"
for tag in "Key=Lab,Value=fixer" "Key=Owner,Value=fixer" "Key=TTL,Value=20"; do grep "create-stack" "$T/calls.log" | grep -q -- "$tag" || fail "the stack has no tag $tag"; done
grep -q "^fixer .* stack defense-factory-lab-fixer$" "$T/locks/fixer.lock" || fail "no lock for the lab fixer: $(cat "$T/locks/fixer.lock" 2>/dev/null)"
ok "up creates defense-factory-lab-fixer with Owner, Lab and TTL, and takes the lock of the lab fixer"

# 3. A second run with the same name is refused by the lock. Another name is not.
: > "$T/calls.log"
if out="$(run fixer up 2>&1)"; then fail "a second up of the lab fixer did not stop"; fi
grep -q "Lab fixer is locked" <<< "$out" || fail "the lock refusal does not say why: $out"
! grep -q "create-stack" "$T/calls.log" || fail "a second stack of the lab fixer was created"
run validator up > /dev/null 2>&1 || fail "the lab validator was blocked by the lab fixer"
ok "one lock per lab: a second run of fixer stops; validator runs at the same time"

# 4. Down asks only for its own lab's images, snapshots and leftovers, and frees its lock.
stacks "[]"
run fixer down > /dev/null 2>&1 || fail "down of the lab fixer did not run"
grep -E "describe-(images|snapshots|volumes) .*Name=tag:project" "$T/calls.log" > "$T/own.log" || fail "down asked for no images, snapshots or disks"
! grep -v "Name=tag:Lab,Values=fixer " "$T/own.log" | grep -q . || fail "down asked without its own Lab tag: $(grep -v 'Name=tag:Lab,Values=fixer ' "$T/own.log")"
! grep -E "validator|worker1" "$T/calls.log" | grep -q . || fail "down of fixer named another lab"
[ ! -e "$T/locks/fixer.lock" ] || fail "down did not free the lock"
ok "down keeps to the Lab tag fixer and frees its lock"

# 5. The janitor: only expired lab stacks of this project; the legacy stack by its lower-case ttl; never a stack that is not a lab's.
stacks "[$(st defense-factory-lab-worker1 $PAST),$(st defense-factory-lab-validator $FUTURE),$(st defense-factory-lab-main $PAST DELETE_IN_PROGRESS),
  {\"name\":\"defense-factory-lab\",\"status\":\"CREATE_COMPLETE\",\"tags\":[{\"Key\":\"project\",\"Value\":\"defense-factory\"},{\"Key\":\"ttl\",\"Value\":\"$PAST\"}]},
  {\"name\":\"defense-factory-agent\",\"status\":\"CREATE_COMPLETE\",\"tags\":[{\"Key\":\"project\",\"Value\":\"defense-factory\"},{\"Key\":\"TTL\",\"Value\":\"$PAST\"}]},
  {\"name\":\"defense-factory-lab-other\",\"status\":\"CREATE_COMPLETE\",\"tags\":[{\"Key\":\"project\",\"Value\":\"someone-else\"},{\"Key\":\"TTL\",\"Value\":\"$PAST\"}]}]"
touch "$T/locks/worker1.lock" "$T/locks/validator.lock"
run fixer janitor > "$T/janitor.out" 2>&1 || fail "janitor did not run: $(cat "$T/janitor.out")"
deleted="$(grep -o "delete-stack --stack-name [a-z0-9-]*" "$T/calls.log" | awk '{print $3}' | sort | tr '\n' ' ')"
[ "$deleted" = "defense-factory-lab defense-factory-lab-worker1 " ] || fail "janitor deleted: '$deleted'"
grep -E "describe-(images|snapshots|volumes) .*Name=tag:project" "$T/calls.log" > "$T/own.log" || fail "janitor did not clean what worker1 left"
grep -q "Name=tag:Lab,Values=worker1 " "$T/own.log" || fail "janitor did not clean with the Lab tag of worker1"
# Every other ask is for what the time before Goal 19 left: the project tag and no Lab tag at all, never another lab's.
! grep -v "Name=tag:Lab,Values=worker1 " "$T/own.log" | grep -v -F "[?!(Tags[?Key=='Lab'])]" | grep -q . || fail "janitor cleaned with neither worker1's Lab tag nor 'no Lab tag'"
grep -F "[?!(Tags[?Key=='Lab'])]" "$T/own.log" | grep -q "Name=tag:Lab" && fail "the legacy clean-up asked with a Lab tag"
[ ! -e "$T/locks/worker1.lock" ] && [ -e "$T/locks/validator.lock" ] || fail "janitor freed the wrong locks"
grep -q "Expired lab stacks deleted: 2" "$T/janitor.out" || fail "janitor did not read back: $(cat "$T/janitor.out")"
ok "janitor deletes only the expired lab stacks (worker1 and the legacy stack), cleans with worker1's Lab tag and what had no Lab tag, frees only worker1's lock"

# 6. One stack that cannot be deleted does not stop the others. While the legacy stack is there, what has no Lab tag stays.
stacks "[$(st defense-factory-lab-worker1 $PAST),$(st defense-factory-lab-validator $PAST)]"
FAKE_ENV="DF_FAKE_FAIL_DELETE=defense-factory-lab-worker1" run fixer janitor > "$T/janitor.out" 2>&1 || fail "janitor stopped at the first failed delete: $(cat "$T/janitor.out")"
grep -q "Not deleted: defense-factory-lab-worker1" "$T/janitor.out" || fail "the failed delete was not named"
grep -q "wait stack-delete-complete --stack-name defense-factory-lab-validator" "$T/calls.log" || fail "the stack after the failed one was not deleted"
stacks "[]"
FAKE_ENV="DF_FAKE_LEGACY=1" run fixer janitor > /dev/null 2>&1 || fail "janitor did not run"
! grep -q -F "[?!(Tags[?Key=='Lab'])]" "$T/calls.log" || fail "janitor cleaned what has no Lab tag while the legacy stack is still there"
ok "janitor goes on after a failed delete, and leaves what has no Lab tag while the legacy stack exists"

# 7. An up that fails after the lock was taken frees the lock again.
stacks "[]"
FAKE_ENV="DF_FAKE_FAIL_CREATE=1" run main up > /dev/null 2>&1 && fail "up of a failed stack did not stop"
[ ! -e "$T/locks/main.lock" ] || fail "a failed up left the lock of main"
ok "a failed up frees its lock"

# 8. Sample buckets (Goal 16): clear deletes only a bucket that has this project's tag AND this lab's Lab tag (checked on the bucket), and down clears them.
: > "$T/calls.log"
run fixer buckets clear > /dev/null 2>&1 || fail "buckets clear did not run"
grep -q "s3api list-buckets --query Buckets\[?starts_with(Name, 'defense-factory-fixer-sample-')\]" "$T/calls.log" || fail "buckets clear did not list with this lab's prefix: $(grep list-buckets "$T/calls.log")"
[ "$(grep -c "s3api delete-bucket" "$T/calls.log")" = "1" ] && grep -q "delete-bucket --bucket defense-factory-fixer-sample-a-111111" "$T/calls.log" || fail "buckets clear did not delete exactly the bucket with both tags: $(grep delete-bucket "$T/calls.log")"
: > "$T/calls.log"; stacks "[]"
run fixer down > /dev/null 2>&1 || fail "down did not run"
grep -q "s3api delete-bucket --bucket defense-factory-fixer-sample-a-111111" "$T/calls.log" || fail "down did not clear the sample buckets"
ok "buckets clear lists by this lab's prefix and deletes only a bucket with both tags; down clears them"

# 9. plant changes the lab, so it holds the lab's lock: another run's lock stops it before any bucket is made; with no lock it takes one; clear frees only that kind of lock.
: > "$T/calls.log"; echo "someone-else 2026-11-12 09:00 SGT stack defense-factory-lab-other" > "$T/locks/fixer.lock"
run fixer buckets plant > "$T/plant.out" 2>&1 && fail "buckets plant ran while another run held the lock"
grep -q "is locked" "$T/plant.out" || fail "plant did not say that the lab is locked: $(cat "$T/plant.out")"
! grep -q "create-bucket" "$T/calls.log" || fail "plant made a bucket under another run's lock"
echo "worker1 2026-11-12 09:00 SGT stack defense-factory-lab-fixer" > "$T/locks/fixer.lock"
run fixer buckets clear > /dev/null 2>&1 || true; [ -e "$T/locks/fixer.lock" ] || fail "clear freed the lock of an up"
command rm -f "$T/locks/fixer.lock"
run fixer buckets plant > /dev/null 2>&1 || true; grep -q "^.* buckets$" "$T/locks/fixer.lock" || fail "plant did not take the lab's lock: $(cat "$T/locks/fixer.lock" 2>/dev/null)"
command rm -f "$T/locks/fixer.lock"
ok "buckets plant stops under another run's lock, takes the lock when there is none, and clear leaves the lock of an up"

# 10. Container images (Goal 12): clear deletes only a repo that has this project's tag AND this lab's Lab tag (checked on the repo itself); plant needs the lab's lock.
: > "$T/calls.log"
run fixer containers clear > /dev/null 2>&1 || fail "containers clear did not run"
grep -q "ecr delete-repository --repository-name defense-factory-fixer-images --force" "$T/calls.log" || fail "containers clear did not delete the repo with both tags: $(grep ecr "$T/calls.log")"
: > "$T/calls.log"
DF_FAKE_REPO_TAGS=1 run fixer containers clear > /dev/null 2>&1 || true
! grep -q "ecr delete-repository" "$T/calls.log" || fail "containers clear deleted a repo that lacks one of the two tags"
: > "$T/calls.log"; stacks "[]"
run fixer down > /dev/null 2>&1 || fail "down did not run"
grep -q "ecr delete-repository --repository-name defense-factory-fixer-images" "$T/calls.log" || fail "down did not clear the sample repo"
: > "$T/calls.log"; echo "someone-else 2026-11-12 09:00 SGT stack defense-factory-lab-other" > "$T/locks/fixer.lock"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/docker"; printf '#!/bin/sh\necho "{\\"tags\\":[\\"2023.12.20261109.0\\"]}"\n' > "$T/bin/curl"; chmod +x "$T/bin/docker" "$T/bin/curl"
run fixer containers plant > "$T/plant.out" 2>&1 && fail "containers plant ran while another run held the lock"
grep -q "is locked" "$T/plant.out" || fail "containers plant did not say that the lab is locked: $(cat "$T/plant.out")"
! grep -q "ecr create-repository" "$T/calls.log" || fail "containers plant made a repo under another run's lock"
command rm -f "$T/locks/fixer.lock" "$T/bin/docker" "$T/bin/curl"
ok "containers clear deletes only a repo with both tags and down clears it; plant stops under another run's lock"

echo "lab.sh with a fake aws: all checks passed"
