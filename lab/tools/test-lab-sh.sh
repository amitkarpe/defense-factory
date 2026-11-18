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
# Switches of the base stack checks: the account cannot be read (inventory, or the base stack), the second create of the base finds it made already.
[ -z "${DF_FAKE_FAIL_INVENTORY:-}" ] || [ "${*:1:2}" != "cloudformation describe-stacks" ] || [ "${3:-}" = "--stack-name" ] || { echo "An error occurred (AccessDenied) when calling the DescribeStacks operation" >&2; exit 255; }
[ -z "${DF_FAKE_BASE_ERR:-}" ] || [[ "$*" != "cloudformation describe-stacks --stack-name defense-factory-base "* ]] || { echo "An error occurred (AccessDenied) when calling the DescribeStacks operation" >&2; exit 255; }
# Switch of the fleet checks (Goal 33): the lab's stack exists.
[ -z "${DF_FAKE_UP:-}" ] || [[ "$*" != "cloudformation describe-stacks --stack-name defense-factory-lab-fixer --query Stacks[0].StackStatus"* ]] || { echo CREATE_COMPLETE; exit 0; }
# Switch of the inventory check: the CLI writes a warning to stderr and still answers with the JSON.
[ -z "${DF_FAKE_WARN_INVENTORY:-}" ] || [ "$*" != "cloudformation describe-stacks --query Stacks[].{name:StackName,status:StackStatus,tags:Tags} --output json" ] || echo "warning: a notice on stderr" >&2
case "$*" in
  "sts get-caller-identity"*) echo 111122223333 ;;
  # The budget's filters, as AWS reads them back (Issue #158): the test writes them to costfilters.json.
  "budgets describe-budget"*"--query Budget.CostFilters"*) cat "$DF_FAKE/costfilters.json" ;;
  "cloudformation describe-stacks --query Stacks[].{name:StackName,status:StackStatus,tags:Tags} --output json") cat "$DF_FAKE/stacks.json" ;;
  # The base stack keeps its state in a file: create writes it, delete removes it; the instance profile follows it.
  "cloudformation create-stack --stack-name defense-factory-base "*)
    echo "${DF_FAKE_BASE_STATE:-CREATE_COMPLETE}" > "$DF_FAKE/base"; /bin/rm -f "$DF_FAKE/noprofile"
    if [ -n "${DF_FAKE_CREATE_EXISTS:-}" ]; then echo "An error occurred (AlreadyExistsException) when calling the CreateStack operation: Stack already exists" >&2; exit 255; fi
    echo arn:aws:cloudformation:fake:stack/defense-factory-base/1 ;;
  "cloudformation delete-stack --stack-name defense-factory-base"*) /bin/rm -f "$DF_FAKE/base"; touch "$DF_FAKE/noprofile" ;;
  "cloudformation describe-stacks --stack-name defense-factory-base "*)
    if [ -f "$DF_FAKE/base" ]; then cat "$DF_FAKE/base"; else echo "An error occurred (ValidationError) when calling the DescribeStacks operation: Stack with id defense-factory-base does not exist" >&2; exit 255; fi ;;
  # The sign-in stack (Goal 28) keeps its state in a file like the base. Its outputs are the pool id and the client id.
  "cloudformation create-stack --stack-name defense-factory-signin "*) echo CREATE_COMPLETE > "$DF_FAKE/signin"; echo arn:aws:cloudformation:fake:stack/defense-factory-signin/1 ;;
  "cloudformation delete-stack --stack-name defense-factory-signin"*) /bin/rm -f "$DF_FAKE/signin" ;;
  "cloudformation describe-stacks --stack-name defense-factory-signin --query Stacks[0].StackStatus"*)
    if [ -f "$DF_FAKE/signin" ]; then cat "$DF_FAKE/signin"; else echo "An error occurred (ValidationError) when calling the DescribeStacks operation: Stack with id defense-factory-signin does not exist" >&2; exit 255; fi ;;
  "cloudformation describe-stacks --stack-name defense-factory-signin --query "*"OutputKey=='ClientId'"*) echo fakeclient0000 ;;
  "cloudformation describe-stacks --stack-name defense-factory-signin --query "*"OutputKey=='PoolId'"*) echo ap-southeast-1_AbCdEf123 ;;
  "iam get-instance-profile"*)
    if [ -f "$DF_FAKE/noprofile" ]; then echo "An error occurred (NoSuchEntity) when calling the GetInstanceProfile operation: not found" >&2; exit 255; fi
    echo profile ;;
  "cloudformation describe-stacks --stack-name defense-factory-lab-fixer --query Stacks[0].Parameters[].ParameterKey"*) echo "${DF_FAKE_KEYS-}" ;;
  "cloudformation describe-stacks --stack-name defense-factory-lab-fixer --query Stacks[0].Parameters"*) echo "${DF_FAKE_SIZE-2}" ;;
  # EC2 Image Builder (Goal 33 M4): the pipeline stack and its one image keep their state in the files ib and ibimg.
  "cloudformation create-stack --stack-name defense-factory-ib-fixer "*) touch "$DF_FAKE/ib"; echo arn:aws:cloudformation:fake:stack/defense-factory-ib-fixer/1 ;;
  "cloudformation describe-stacks --stack-name defense-factory-ib-fixer --query Stacks[0].StackStatus"*) if [ -e "$DF_FAKE/ib" ]; then echo CREATE_COMPLETE; else echo "An error occurred (ValidationError): Stack does not exist" >&2; exit 255; fi ;;
  "cloudformation delete-stack --stack-name defense-factory-ib-fixer"*) /bin/rm -f "$DF_FAKE/ib" ;;
  "imagebuilder list-images --owner Self"*"imageVersionList[].arn"*) [ ! -e "$DF_FAKE/ibimg" ] || echo arn:aws:imagebuilder:ap-southeast-1:111122223333:image/defense-factory-ib-fixer/1.0.0 ;;
  "imagebuilder list-image-build-versions"*) echo arn:aws:imagebuilder:ap-southeast-1:111122223333:image/defense-factory-ib-fixer/1.0.0/1 ;;
  "imagebuilder get-image --image-build-version-arn"*outputResources*) echo ami-0bbbbbbbbbbbbbbb0 ;;
  "imagebuilder delete-image"*) /bin/rm -f "$DF_FAKE/ibimg" ;;
  "ec2 describe-images --owners self --include-disabled --filters"*"Name=image-id,Values=ami-"*) echo snap-0cccccccccccccccc ;;
  "cloudformation describe-stacks --stack-name "*) echo "An error occurred (ValidationError): Stack does not exist" >&2; exit 255 ;;
  "ec2 describe-vpcs"*) echo vpc-0aaaaaaaaaaaaaaa0 ;;
  "ec2 describe-instance-type-offerings"*) printf 'ap-southeast-1a\tap-southeast-1b\n' ;;
  "ec2 describe-subnets"*) echo subnet-0aaaaaaaaaaaaaaa0 ;;
  # A disabled page-made monthly image: AWS lists it only with --include-disabled (DF_FAKE_DISABLED=1 puts one there).
  "ec2 describe-images --owners self --include-disabled --filters"*"Name=name,Values=defense-factory-image-"*"ImageId"*) [ -z "${DF_FAKE_DISABLED-}" ] || echo ami-0fffffffffffffff0 ;;
  "ec2 describe-images --owners self --query"*) echo "${DF_FAKE_USED-}" ;;
  "ec2 describe-snapshots --owner-ids self --filters"*"Name=tag:purpose,Values=monthly-image"*) echo "${DF_FAKE_SNAPS-}" ;;
  # Snapshots from before a fix (#469): DF_FAKE_BF_PENDING reads still say "1 pending" (a counter file), then 0; the list answers DF_FAKE_BF.
  "ec2 describe-snapshots --owner-ids self --filters"*"Name=tag:purpose,Values=before-fix"*"State=='pending'"*)
    n="$(cat "$DF_FAKE/bfp" 2>/dev/null || echo "${DF_FAKE_BF_PENDING:-0}")"; if [ "$n" -gt 0 ]; then echo 1; echo $((n-1)) > "$DF_FAKE/bfp"; else echo 0; fi ;;
  "ec2 describe-snapshots --owner-ids self --filters"*"Name=tag:purpose,Values=before-fix"*"[?State!='pending']"*) echo "${DF_FAKE_BF-}" ;;
  "ec2 describe-images --owners amazon"*) echo ami-0aaaaaaaaaaaaaaa0 ;;
  "s3api list-buckets"*) printf 'defense-factory-fixer-sample-a-111111\tdefense-factory-fixer-sample-b-111111\n' ;;
  "s3api get-bucket-tagging --bucket defense-factory-fixer-sample-a-111111"*) echo 2 ;;
  "s3api get-bucket-tagging --bucket defense-factory-fixer-sample-b-111111"*) echo 1 ;;
  "ecr describe-repositories --repository-names defense-factory-fixer-images --query repositories[0].repositoryName"*) grep -q "ecr delete-repository" "$DF_FAKE/calls.log" && exit 255; echo defense-factory-fixer-images ;;
  "ecr describe-repositories --repository-names defense-factory-fixer-images --query repositories[0].repositoryArn"*) echo arn:aws:ecr:fake:repository/defense-factory-fixer-images ;;
  "ecr list-tags-for-resource"*) echo "${DF_FAKE_REPO_TAGS:-2}" ;;
  # ssm-check (Issue #165): server a is running; a call is answered by name; a document in DF_FAKE_SSM_BAD is run by no agent (exit code -1), another is refused by the API.
  "ec2 describe-instances"*"Reservations[0].Instances[0].InstanceId"*) echo "${DF_FAKE_SERVER:-i-0aaaaaaaaaaaaaaa0}" ;;
  "ssm describe-instance-information"*) echo "${DF_FAKE_PING:-Online}" ;;
  "ssm send-command --document-name "*)
    [ -z "${DF_FAKE_SSM_REFUSE:-}" ] || [[ "$*" != *"$DF_FAKE_SSM_REFUSE"* ]] || { echo "An error occurred (InvalidParameters) when calling the SendCommand operation: pattern" >&2; exit 255; }
    echo "cmd-${4}" ;;
  "ssm get-command-invocation --command-id "*)
    if [ -n "${DF_FAKE_SSM_BAD:-}" ] && [[ "$*" == *"$DF_FAKE_SSM_BAD"* ]]; then printf 'Failed\t-1\n'; else printf 'Failed\t1\n'; fi ;;
  # Fleet checks (Goal 33): the vCPU quota, the vCPUs in use (a JSON list of [cores, threads]) and the servers this lab runs.
  "service-quotas get-service-quota"*) echo "${DF_FAKE_QUOTA:-16.0}" ;;
  "ec2 describe-instances"*CpuOptions*) echo "${DF_FAKE_CPUS:-[]}" ;;
  "ec2 describe-instances"*"length(Reservations"*) echo "${DF_FAKE_MINE-0}" ;;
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

# Digits only (600). GNU stat answers `-c %a`; BSD stat answers `-f %Lp`. A form that fails can still write text:
# only a form that exits 0 is the mode. Both failing is a failure, and the stat errors are kept.
file_mode() {
  local out
  if out=$(stat -c %a "$1" 2>/dev/null); then printf '%s' "$out"; return 0; fi
  if out=$(stat -f %Lp "$1" 2>/dev/null); then printf '%s' "$out"; return 0; fi
  echo "The file mode of $1 could not be read." >&2
  stat -c %a "$1" >&2 || true
  stat -f %Lp "$1" >&2 || true
  return 1
}

# Mode 600 is private. An open mode is not. A failed stat's text is not a mode.
: > "$T/calls.log"
install -m 600 /dev/null "$T/private-file"
install -m 644 /dev/null "$T/open-file"
[ "$(file_mode "$T/private-file")" = "600" ] || fail "a private file was not mode 600 (mode $(file_mode "$T/private-file"))"
[ "$(file_mode "$T/open-file")" = "644" ] || fail "an open file was not mode 644 (mode $(file_mode "$T/open-file"))"
[ "$(file_mode "$T/open-file")" = "600" ] && fail "an open file was treated as private"
mkdir -p "$T/fakestat"
printf '%s\n' '#!/bin/sh' 'if [ "$1" = "-c" ]; then echo "JUNK FROM A FAILED STAT"; exit 1; fi' 'if [ "$1" = "-f" ]; then echo 600; exit 0; fi' 'exit 1' > "$T/fakestat/stat"
chmod +x "$T/fakestat/stat"
[ "$(PATH="$T/fakestat:$PATH" file_mode "$T/private-file")" = "600" ] || fail "a failed GNU stat's text became the mode"
printf '%s\n' '#!/bin/sh' 'if [ "$1" = "-c" ]; then echo 600; exit 0; fi' 'echo "JUNK FROM A FAILED STAT"; exit 1' > "$T/fakestat/stat"
[ "$(PATH="$T/fakestat:$PATH" file_mode "$T/private-file")" = "600" ] || fail "a failed BSD stat's text became the mode"
printf '%s\n' '#!/bin/sh' 'echo STAT-FAILED >&2; exit 1' > "$T/fakestat/stat"
if PATH="$T/fakestat:$PATH" file_mode "$T/private-file" >"$T/mode.out" 2>"$T/mode.err"; then fail "a file whose mode could not be read was accepted"; fi
[ ! -s "$T/mode.out" ] || fail "a failed stat wrote a mode: $(cat "$T/mode.out")"
grep -q "STAT-FAILED" "$T/mode.err" || fail "the stat error was hidden: $(cat "$T/mode.err")"
ok "file mode is the successful stat only: 600 is private, 644 is not, and a failed stat is a failure"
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

# 7b. The stack is accepted, then the local record cannot be written: up still says "Creating <stack>." first, so e2e.sh knows it owns the stack.
stacks "[]"; command rm -f "$T/evidence/record.log"; mkdir "$T/evidence/record.log"   # a folder where the file belongs: every append to it fails
out="$(run main up 2>&1)" && fail "up went on although its record could not be written"
echo "$out" | grep -q "^Creating defense-factory-lab-main\. " || fail "up did not say Creating before the record that failed: $out"
grep -q "create-stack --stack-name defense-factory-lab-main " "$T/calls.log" || fail "up did not create the stack"
rmdir "$T/evidence/record.log"
ok "up says Creating <stack>. right after the stack was accepted, before the record that can fail"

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

# 11. The shared base stack (Issue #157). Only AWS's own "does not exist" / NoSuchEntity answers count as absent; an unread inventory never reaches delete-stack.
base() { run main base "$@"; }
count() { grep -c "$1" "$T/calls.log" || true; }
command rm -f "$T/base" "$T/noprofile"; stacks "[]"
base up > /dev/null 2>&1 || fail "base up did not run"
[ "$(count 'create-stack --stack-name defense-factory-base ')" = "1" ] || fail "base up did not create the base stack once"
: > "$T/calls.log"; base up > "$T/base.out" 2>&1 || fail "second base up failed"
[ "$(count 'create-stack')" = "0" ] && grep -q "nothing to do" "$T/base.out" || fail "a second base up created again: $(cat "$T/base.out")"
ok "base up creates the base once and reads the profile back; a second up does nothing"

command rm -f "$T/base" "$T/noprofile"; : > "$T/calls.log"; echo ROLLBACK_COMPLETE > "$T/base"
if base up > "$T/base.out" 2>&1; then fail "base up accepted a ROLLBACK_COMPLETE base stack"; fi
[ "$(count 'create-stack')" = "0" ] && [ "$(count 'delete-stack')" = "0" ] || fail "base up changed a base stack in ROLLBACK_COMPLETE"
command rm -f "$T/base"; : > "$T/calls.log"
if FAKE_ENV="DF_FAKE_BASE_STATE=CREATE_IN_PROGRESS" base up > "$T/base.out" 2>&1; then fail "base up reported success while the base stack was still CREATE_IN_PROGRESS"; fi
command rm -f "$T/base"; : > "$T/calls.log"
FAKE_ENV="DF_FAKE_CREATE_EXISTS=1" base up > "$T/base.out" 2>&1 || fail "base up did not wait for a base stack made by another run at the same moment: $(cat "$T/base.out")"
grep -q "same moment" "$T/base.out" || fail "the concurrent create was not named: $(cat "$T/base.out")"
ok "base up succeeds only for a complete base stack (not ROLLBACK_COMPLETE or CREATE_IN_PROGRESS) and waits for a base stack another run created"

command rm -f "$T/base" "$T/noprofile"; : > "$T/calls.log"
if FAKE_ENV="DF_FAKE_BASE_ERR=1" base status > "$T/base.out" 2>&1; then fail "base status took an unreadable base stack for 'not there'"; fi
grep -q "Could not read the base stack" "$T/base.out" || fail "the unreadable base stack was not named: $(cat "$T/base.out")"
ok "a base stack that cannot be read is an error, not 'NONE'"

# base down: an inventory that cannot be read, or lab stacks still there, never reach delete-stack.
echo CREATE_COMPLETE > "$T/base"; rm -f "$T/noprofile"; stacks "[]"
if FAKE_ENV="DF_FAKE_FAIL_INVENTORY=1" base down > "$T/base.out" 2>&1; then fail "base down went on after the inventory failed"; fi
[ "$(count 'delete-stack')" = "0" ] || fail "base down reached delete-stack after the inventory failed: $(cat "$T/calls.log")"
grep -q "Could not read the stacks" "$T/base.out" || fail "the failed inventory was not named: $(cat "$T/base.out")"
stacks "[$(st defense-factory-lab-worker1 $FUTURE)]"
if base down > "$T/base.out" 2>&1; then fail "base down went on while a lab stack exists"; fi
[ "$(count 'delete-stack')" = "0" ] || fail "base down deleted the base under a lab stack"
ok "base down never reaches delete-stack when the inventory cannot be read or a lab stack still exists"

# base down: no base stack but a profile that exists is not ours to delete; the normal down reads back NoSuchEntity.
command rm -f "$T/base" "$T/noprofile"; stacks "[]"
if base down > "$T/base.out" 2>&1; then fail "base down passed with a profile that is there and no base stack"; fi
[ "$(count 'delete-stack')" = "0" ] || fail "base down deleted something with no base stack"
echo CREATE_COMPLETE > "$T/base"
base down > "$T/base.out" 2>&1 || fail "base down did not run: $(cat "$T/base.out")"
[ "$(count 'delete-stack --stack-name defense-factory-base')" = "1" ] && grep -q "instance profile gone" "$T/base.out" || fail "base down did not delete once and read the profile back: $(cat "$T/base.out")"
ok "base down deletes the base only with an inventory of 0 lab stacks, and only NoSuchEntity proves the profile gone"

# 12. The notes of Issue #158.
# (1) The subnet picker asks for the server type that servers.yaml names, not a typed one. A copy of the lab folder with another type proves it.
COPY="$T/labcopy"; mkdir -p "$COPY"
for f in "$(dirname "$LAB_SH")"/*; do [ "$(basename "$f")" = servers.yaml ] || ln -s "$f" "$COPY/$(basename "$f")"; done
sed 's/Default: t3.small/Default: t3.micro/' "$(dirname "$LAB_SH")/servers.yaml" > "$COPY/servers.yaml"
command rm -f "$T/base" "$T/noprofile"; stacks "[]"
LAB_SH="$COPY/lab.sh" run main show > "$T/show.out" 2>&1 || fail "show of the copy with another server type did not run: $(cat "$T/show.out")"
grep -q "describe-instance-type-offerings .*Values=t3.micro" "$T/calls.log" && ! grep -q "Values=t3.small" "$T/calls.log" || fail "the subnet picker did not ask for the type of servers.yaml"
grep -q "2 servers   t3.micro" "$T/show.out" || fail "the plan does not name the type of servers.yaml: $(cat "$T/show.out")"
sed 's/Default: t3.small, //' "$(dirname "$LAB_SH")/servers.yaml" > "$COPY/servers.yaml"
if LAB_SH="$COPY/lab.sh" run main show > "$T/show.out" 2>&1; then fail "show went on with a servers.yaml that names no server type"; fi
grep -q "Could not read the server type" "$T/show.out" || fail "the missing server type was not named: $(cat "$T/show.out")"
ok "the subnet picker and the plan read the server type from servers.yaml, and stop when it is not there"

# (3) inventory keeps the CLI's stderr apart from the JSON: a warning on a good answer must not break the JSON.
echo CREATE_COMPLETE > "$T/base"; command rm -f "$T/noprofile"; stacks "[]"
FAKE_ENV="DF_FAKE_WARN_INVENTORY=1" base down > "$T/base.out" 2>&1 || fail "a warning on stderr broke the inventory: $(cat "$T/base.out")"
[ "$(count 'delete-stack --stack-name defense-factory-base')" = "1" ] || fail "base down did not go on after a warning on stderr"
ok "inventory keeps stderr apart: a warning with a good answer does not stop base down"

# (2) The budget read-back reads the filters as JSON and needs both: this account and the project tag.
costf() { echo "{\"LinkedAccount\":[\"${1}\"],\"TagKeyValue\":[\"${2}\"]}" > "$T/costfilters.json"; }
project() { run main project setup > "$T/project.out" 2>&1; }
costf 111122223333 'user:project$defense-factory'
project || fail "project setup did not pass with both filters: $(cat "$T/project.out")"
grep -q "Budget defense-factory: ready" "$T/project.out" || fail "project setup did not say the budget is ready"
costf 111122223333 'user:project$other'
if project; then fail "project setup passed with the wrong project tag"; fi
costf 111122223333 ''
echo '{"LinkedAccount":["111122223333"]}' > "$T/costfilters.json"
if project; then fail "project setup passed with no tag filter"; fi
costf 999900001111 'user:project$defense-factory'
if project; then fail "project setup passed with another account"; fi
grep -q "does not show both filters" "$T/project.out" || fail "the failed read-back was not named: $(cat "$T/project.out")"
echo '{"LinkedAccount":["111122223333","999900001111"],"TagKeyValue":["user:project$defense-factory"]}' > "$T/costfilters.json"
if project; then fail "project setup passed with a second account in the filter"; fi
ok "project setup passes only when the budget filters are exactly this account and the project tag"

# 12. The sign-in stack and its users (Goal 28): up makes the stack once and writes the client id; add needs a password in the environment and never prints it;
# down deletes the stack and the file, and reads back.
signin() { DF_COGNITO_FILE="$T/cognito.json" run main signin "$@"; }
command rm -f "$T/signin" "$T/cognito.json"; stacks "[]"
signin up > "$T/signin.out" 2>&1 || fail "signin up did not run: $(cat "$T/signin.out")"
grep -q '"clientId":"fakeclient0000"' "$T/cognito.json" || fail "signin up did not write the client id"
mode=$(file_mode "$T/cognito.json") || fail "the Cognito file mode could not be read"
[ "$mode" = "600" ] || fail "the Cognito file is not private to this Mac user (mode $mode)"
: > "$T/calls.log"; signin up > "$T/signin.out" 2>&1 || fail "second signin up failed"
[ "$(count 'create-stack')" = "0" ] || fail "a second signin up created the stack again"
if signin add asha@example.test > "$T/signin.out" 2>&1; then fail "signin add ran with no password in the environment"; fi
grep -q "DF_SIGNIN_PASSWORD" "$T/signin.out" || fail "signin add did not say where the password comes from"
[ "$(count 'admin-create-user')" = "0" ] || fail "signin add made a user with no password"
if DF_SIGNIN_PASSWORD="Secret-pass-12345" signin add "not an address" > /dev/null 2>&1; then fail "signin add took something that is not an e-mail address"; fi
DF_SIGNIN_PASSWORD="Secret-pass-12345" signin add asha@example.test > "$T/signin.out" 2>&1 || fail "signin add failed: $(cat "$T/signin.out")"
! grep -q "Secret-pass-12345" "$T/signin.out" || fail "signin add printed the password"
! grep -q "Secret-pass-12345" "$T/calls.log" || fail "signin add put the password in an aws argument"
[ "$(count 'admin-set-user-password')" = "1" ] || fail "signin add did not set a permanent password"
signin remove asha@example.test > /dev/null 2>&1 || fail "signin remove failed"
[ "$(count 'admin-delete-user')" = "1" ] || fail "signin remove did not delete the user"
signin down > "$T/signin.out" 2>&1 || fail "signin down failed: $(cat "$T/signin.out")"
[ ! -e "$T/cognito.json" ] && [ ! -e "$T/signin" ] || fail "signin down left the file or the stack"
grep -q "Read back: gone" "$T/signin.out" || fail "signin down did not read back"
ok "signin up makes the stack once and a private client-id file; add needs a password from the environment and never prints it; remove deletes the user; down deletes both and reads back"
# ssm-check (Issue #165): one call to each of the 3 package documents, with 40 names of 81 characters; it passes when the agent ran each one (an exit code of 0 or more, even
# a script that stopped at "no match"); it fails for a document that no agent ran (-1) or that the API refused. Nothing but send-command and reads is called.
stacks "[]"
run fixer ssm-check > "$T/ssm.out" 2>&1 || fail "ssm-check failed although the agent ran all 3: $(cat "$T/ssm.out")"
[ "$(grep -c 'send-command' "$T/calls.log")" = 3 ] || fail "ssm-check did not send exactly 3 calls"
for kind in check-packages update-packages undo-update; do grep -q "send-command --document-name defense-factory-lab-fixer-$kind " "$T/calls.log" || fail "no call to $kind"; done
grep -q 'Packages":\["dfchk-01-x\{72\} ' "$T/calls.log" || grep -q "dfchk-40-" "$T/calls.log" || fail "the name list is not the full size"
longest="$(grep 'send-command --document-name defense-factory-lab-fixer-check-packages' "$T/calls.log" | grep -o 'dfchk-[0-9]*-x*' | awk '{ if (length($0) > m) m = length($0) } END { print m }')"
[ "$longest" = 81 ] || fail "a name is not 81 characters long ($longest)"
grep -c 'dfchk-' <(grep 'send-command --document-name defense-factory-lab-fixer-check-packages' "$T/calls.log" | grep -o 'dfchk-[0-9]*-x*') | grep -qx 40 || fail "the list does not hold 40 names"
! grep -qE "ec2 (run-instances|terminate)|cloudformation (create|delete|update)|ssm (put|create|delete)" "$T/calls.log" || fail "ssm-check changed something"
ok "ssm-check sends one call to each of 3 package documents with 40 names of 81 characters and passes when the agent ran them (even a script that stopped at no match)"
FAKE_ENV="DF_FAKE_SSM_BAD=check-packages" run fixer ssm-check > "$T/ssm.out" 2>&1 && fail "ssm-check passed although the agent did not run check-packages" || true
grep -q "FAIL .*check-packages: the agent did not run it" "$T/ssm.out" || fail "the failed document is not named: $(cat "$T/ssm.out")"
grep -q "ok   .*update-packages" "$T/ssm.out" || fail "the other documents are not reported: $(cat "$T/ssm.out")"
FAKE_ENV="DF_FAKE_SSM_REFUSE=undo-update" run fixer ssm-check > "$T/ssm.out" 2>&1 && fail "ssm-check passed although the API refused a document" || true
grep -q "FAIL .*undo-update: Systems Manager refused the call: .*InvalidParameters" "$T/ssm.out" || fail "the refusal is not named: $(cat "$T/ssm.out")"
FAKE_ENV="DF_FAKE_SERVER=None" run fixer ssm-check > "$T/ssm.out" 2>&1 && fail "ssm-check ran with no server" || true
grep -q "is not running. Run 'up' first" "$T/ssm.out" || fail "a missing server is not named: $(cat "$T/ssm.out")"
: > "$T/calls.log"
FAKE_ENV="DF_FAKE_PING=ConnectionLost" run fixer ssm-check > "$T/ssm.out" 2>&1 && fail "ssm-check ran with a server that is not Online" || true
grep -q "is not Online in Systems Manager (ConnectionLost)" "$T/ssm.out" || fail "an offline server is not named: $(cat "$T/ssm.out")"
! grep -q "ssm send-command" "$T/calls.log" || fail "a command was sent to a server that is not Online"
ok "ssm-check fails for a document that no agent ran, or that the API refused, and says which; it stops when server a is not running"

# 13. A bigger fleet (Goal 33): 2, 4, 6 or 8 servers. More servers need room in the account's vCPU quota (shared by all labs, 2 vCPUs a server); a smaller fleet always goes.
fleet() { ( export DF_FAKE_UP=1 DF_FAKE_MINE="$1" DF_FAKE_CPUS="$2" DF_FAKE_SIZE="${4-2}"; run fixer servers "$3" ); } # fleet <servers this lab runs> <vCPU list> <wanted> [size the stack is set to, 2]
two='[[1,2],[1,2]]' ten='[[1,2],[1,2],[1,2],[1,2],[1,2]]'
stacks "[]"
if run fixer servers 3 > "$T/fleet.out" 2>&1; then fail "servers 3 was accepted"; fi
grep -q "Usage: lab/lab.sh servers <2|4|6|8>" "$T/fleet.out" || fail "no usage for servers 3: $(cat "$T/fleet.out")"
if run fixer servers 6 > "$T/fleet.out" 2>&1; then fail "servers 6 ran with no stack"; fi
grep -q "does not exist. Run 'up'" "$T/fleet.out" || fail "a missing stack is not named: $(cat "$T/fleet.out")"
! grep -q "update-stack" "$T/calls.log" || fail "a fleet was changed with no stack"
: > "$T/calls.log"
fleet 2 "$two" 6 > "$T/fleet.out" 2>&1 || fail "servers 6 failed although it fits: $(cat "$T/fleet.out")"
grep "update-stack" "$T/calls.log" | grep -q "ParameterKey=Servers,ParameterValue=6" || fail "servers 6 did not ask for 6 servers"
# The vCPUs in use are only the ones this quota counts: On-Demand, Standard families (Codex on PR 192).
grep "describe-instances" "$T/calls.log" | grep CpuOptions | grep -q 'InstanceLifecycle!=`"spot"`' || fail "the vCPU count does not leave out Spot instances"
grep "describe-instances" "$T/calls.log" | grep CpuOptions | grep -q 'starts_with(InstanceType, `"t"`)' || fail "the vCPU count does not keep to the Standard families"
for other in mac inf dl hpc trn; do grep "describe-instances" "$T/calls.log" | grep CpuOptions | grep -q "!starts_with(InstanceType, \`\"$other\"\`)" || fail "the vCPU count counts $other instances"; done
: > "$T/calls.log"
if fleet 2 "$ten" 8 > "$T/fleet.out" 2>&1; then fail "servers 8 ran although the quota is full"; fi
grep -q "quota is 16; 10 are in use. 6 more servers need 12, so only 3 more fit" "$T/fleet.out" || fail "the refusal does not give the numbers: $(cat "$T/fleet.out")"
! grep -q "update-stack" "$T/calls.log" || fail "a fleet that does not fit was changed"
: > "$T/calls.log"
fleet 4 "[[1,2],[1,2],[1,2],[1,2],[1,2],[1,2],[1,2],[1,2]]" 2 > "$T/fleet.out" 2>&1 || fail "a smaller fleet was refused: $(cat "$T/fleet.out")"
grep "update-stack" "$T/calls.log" | grep -q "ParameterKey=Servers,ParameterValue=2" || fail "servers 2 did not ask for 2 servers"
# Goal 33 M4: an older stack has no image setting for servers c to h and starts them at the default; a stack that has one keeps its value (UsePreviousValue).
: > "$T/calls.log"
( export DF_FAKE_KEYS=$'ImageA\tImageB\tImageC\tImageF'; fleet 2 "$two" 6 > "$T/fleet.out" 2>&1 ) || fail "servers 6 failed on a stack with image settings: $(cat "$T/fleet.out")"
upd="$(grep "update-stack" "$T/calls.log")"
for k in ImageC ImageF; do grep -q "ParameterKey=$k,UsePreviousValue=true" <<< "$upd" || fail "the stack has $k but update did not keep it"; done
for k in ImageD ImageE ImageG ImageH; do ! grep -q "ParameterKey=$k" <<< "$upd" || fail "update named $k, which the stack does not have yet"; done
: > "$T/calls.log"
fleet 2 "$two" 6 > "$T/fleet.out" 2>&1 || fail "servers 6 failed on an older stack"
! grep "update-stack" "$T/calls.log" | grep -q "ParameterKey=Image[C-H]" || fail "an older stack was sent image settings it does not have"
# An unreadable count or vCPU list stops the change: it never counts as 0 (Codex and gatekeeper on PR 192).
for bad in "" None; do
  : > "$T/calls.log"
  if fleet "$bad" "$two" 6 > "$T/fleet.out" 2>&1; then fail "servers 6 went on with the server count '$bad'"; fi
  grep -q "is not a number" "$T/fleet.out" || fail "an unreadable server count '$bad' is not named: $(cat "$T/fleet.out")"
  ! grep -q "update-stack" "$T/calls.log" || fail "a fleet was changed with the server count '$bad'"
done
for bad in "null" "{}" "[null,null]" "[[null,null]]" '[["",""]]' "[[1]]" "[[0,2]]" "[[1.5,2]]" "nope"; do
  : > "$T/calls.log"
  if fleet 2 "$bad" 6 > "$T/fleet.out" 2>&1; then fail "servers 6 went on with the vCPU list '$bad'"; fi
  ! grep -q "update-stack" "$T/calls.log" || fail "a fleet was changed with the vCPU list '$bad'"
done
# A smaller fleet is decided by the size the stack is set to: an 8-server stack with 2 servers running (the others deleted themselves) goes to 6 with a full quota and an unreadable list.
: > "$T/calls.log"
( export DF_FAKE_KEYS=$'ImageA\tImageB\tImageC'; fleet 2 "$ten" 6 8 > "$T/fleet.out" 2>&1 ) || fail "a shrink from a stack of 8 was refused: $(cat "$T/fleet.out")"
grep "update-stack" "$T/calls.log" | grep -q "ParameterKey=Servers,ParameterValue=6" || fail "the shrink to 6 did not ask for 6 servers"
! grep -q "service-quotas" "$T/calls.log" || fail "a shrink read the quota"
# Codex P1 on PR 200: a fleet of 4 or more made with the older template has no image setting on c to h; the new template would replace those servers. Refused, nothing sent. Shrinking to 2 goes.
for want in 6 8; do
  : > "$T/calls.log"
  if fleet 4 "[[1,2],[1,2],[1,2],[1,2]]" "$want" 4 > "$T/fleet.out" 2>&1; then fail "servers $want went on with an older stack of 4"; fi
  grep -q "made with an older template: updating would replace servers c to h" "$T/fleet.out" || fail "the older stack is not named: $(cat "$T/fleet.out")"
  ! grep -q "update-stack" "$T/calls.log" || fail "an older stack of 4 was updated"
done
: > "$T/calls.log"
fleet 4 "[[1,2],[1,2],[1,2],[1,2]]" 2 4 > "$T/fleet.out" 2>&1 || fail "a shrink to 2 of an older stack was refused: $(cat "$T/fleet.out")"
grep "update-stack" "$T/calls.log" | grep -q "ParameterKey=Servers,ParameterValue=2" || fail "the shrink of an older stack to 2 did not go"
: > "$T/calls.log"
fleet 2 "$two" 6 abc > "$T/fleet.out" 2>&1 && fail "a stack size that is not a number went on"
! grep -q "update-stack" "$T/calls.log" || fail "a fleet was changed with an unreadable stack size"
ok "servers takes 2, 4, 6 or 8; a bigger fleet is checked against the shared vCPU quota first and refused with the numbers; a smaller fleet always goes"

# 14. EC2 Image Builder (Goal 33 M4): one pipeline stack per lab; "down" deletes the image records, the image and its snapshot BEFORE the stack (a recipe in use cannot be deleted).
stacks "[]"; /bin/rm -f "$T/ib" "$T/ibimg" "$T/noprofile"
if run fixer imagebuilder sing > "$T/ib.out" 2>&1; then fail "imagebuilder sing was accepted"; fi
grep -q "Usage: lab/lab.sh imagebuilder" "$T/ib.out" || fail "no usage for a bad imagebuilder command: $(cat "$T/ib.out")"
if run fixer imagebuilder up > "$T/ib.out" 2>&1; then fail "imagebuilder up ran with no lab stack"; fi
grep -q "lab stack defense-factory-lab-fixer is not there" "$T/ib.out" || fail "a missing lab stack is not named: $(cat "$T/ib.out")"
! grep -q "create-stack --stack-name defense-factory-ib" "$T/calls.log" || fail "the pipeline was made with no lab stack"
: > "$T/calls.log"
( export DF_FAKE_UP=1; run fixer imagebuilder up > "$T/ib.out" 2>&1 ) || fail "imagebuilder up failed: $(cat "$T/ib.out")"
c="$(grep "create-stack --stack-name defense-factory-ib-fixer " "$T/calls.log")"
for need in "CAPABILITY_IAM" "ParameterKey=Lab,ParameterValue=fixer" "Key=Lab,Value=fixer" "Key=project,Value=defense-factory" "Key=TTL,Value="; do grep -q -- "$need" <<< "$c" || fail "the pipeline stack lacks $need"; done
[ ! -e "$T/locks/fixer.lock" ] || true
touch "$T/ibimg"; : > "$T/calls.log"
run fixer imagebuilder down > "$T/ib.out" 2>&1 || fail "imagebuilder down failed: $(cat "$T/ib.out")"
line() { grep -n -- "$1" "$T/calls.log" | head -1 | cut -d: -f1; }
d="$(line "imagebuilder delete-image")" tg="$(line "ec2 create-tags --resources snap-0cccccccccccccccc")" r="$(line "ec2 deregister-image --image-id ami-0bbbbbbbbbbbbbbb0")" sn="$(line "ec2 delete-snapshot --snapshot-id snap-0cccccccccccccccc")" ds="$(line "cloudformation delete-stack --stack-name defense-factory-ib-fixer")"
[ -n "$d" ] && [ -n "$r" ] && [ -n "$sn" ] && [ -n "$ds" ] || fail "down missed a step (delete-image '$d', deregister '$r', snapshot '$sn', delete-stack '$ds')"
# Codex P2 on PR 201: the build record goes LAST, so a failed image or snapshot delete leaves it for the next run; the snapshots are tagged before the image goes.
[ -n "$tg" ] && [ "$tg" -lt "$r" ] && [ "$r" -lt "$sn" ] && [ "$sn" -lt "$d" ] && [ "$d" -lt "$ds" ] || fail "down deleted in the wrong order (tags '$tg', deregister '$r', snapshot '$sn', delete-image '$d', delete-stack '$ds')"
grep "ec2 create-tags --resources snap-0cccccccccccccccc" "$T/calls.log" | grep -q "Key=Lab,Value=fixer" || fail "the snapshot was not tagged with this lab before it was deleted"
grep "ec2 describe-images --owners self --include-disabled --filters" "$T/calls.log" | grep "Name=image-id"  | grep -q "Name=tag:Lab,Values=fixer" || fail "the image was not checked for this lab's Lab tag before it was deregistered"
# Codex P2 on PR 215: a disabled Image Builder image is still registered, so its lookup by image-id and the read-back both use --include-disabled.
grep "Name=image-id,Values=ami-" "$T/calls.log" | grep -q -- "--include-disabled" || fail "the image lookup by id leaves out a disabled Image Builder image (it would stay registered)"
grep "Name=name,Values=defense-factory-image-ib-" "$T/calls.log" | grep -q -- "--include-disabled" || fail "the read-back of images left leaves out disabled images"
grep -q "Image Builder of lab fixer: stack NONE, image records left: 0" "$T/ib.out" || fail "no read-back of 0: $(cat "$T/ib.out")"
# "lab down" clears Image Builder too, also when the lab stack is already gone, and with nothing there it deregisters nothing.
touch "$T/ib" "$T/ibimg"; : > "$T/calls.log"
run fixer down > /dev/null 2>&1 || fail "down failed"
grep -q "imagebuilder delete-image" "$T/calls.log" && grep -q "cloudformation delete-stack --stack-name defense-factory-ib-fixer" "$T/calls.log" || fail "down left the Image Builder image or stack"
: > "$T/calls.log"; run fixer imagebuilder down > /dev/null 2>&1 || fail "a second imagebuilder down failed"
! grep -qE "deregister-image|delete-snapshot|delete-image|delete-stack" "$T/calls.log" || fail "a down with nothing there deleted something"
# Codex P2 on PR 201: the sweep after the builds deletes only snapshots that no registered image uses; the snapshot of a page-made image stays (AWS would refuse it as in use).
: > "$T/calls.log"
( export DF_FAKE_SNAPS=$'snap-0ddddddddddddddd0\tsnap-0eeeeeeeeeeeeeee0' DF_FAKE_USED="snap-0ddddddddddddddd0"; run fixer imagebuilder down > "$T/ib.out" 2>&1 ) || fail "imagebuilder down failed with a page-made image: $(cat "$T/ib.out")"
grep -q "ec2 delete-snapshot --snapshot-id snap-0eeeeeeeeeeeeeee0" "$T/calls.log" || fail "an orphan snapshot was not deleted"
! grep -q "snap-0ddddddddddddddd0" <(grep "delete-snapshot" "$T/calls.log") || fail "the snapshot of a registered image was deleted"
grep "ec2 describe-images --owners self --query" "$T/calls.log" | grep -q -- "--include-disabled" || fail "the used-snapshot list leaves out disabled images (still registered, still holding snapshots)"
# Codex P2 on PR 215 (round 2): delete_images and "images" list disabled monthly images too; with one there, "down" deregisters it (else its snapshot stays in use and the cleanup stops).
: > "$T/calls.log"
( export DF_FAKE_DISABLED=1; run fixer down > "$T/ib.out" 2>&1 ) || fail "down failed with a disabled page-made image: $(cat "$T/ib.out")"
grep -q "ec2 deregister-image --image-id ami-0fffffffffffffff0" "$T/calls.log" || fail "down left a disabled page-made image registered"
: > "$T/calls.log"; run fixer images > "$T/ib.out" 2>&1 || fail "images failed"
grep "length(Images" "$T/calls.log" | grep "defense-factory-image-" | grep -q -- "--include-disabled" || fail "the images count leaves out disabled images"
ok "imagebuilder up needs the lab stack, tags the pipeline stack with the lab; down tags the snapshots, deletes the image and its snapshot (checked for this lab's tag), then the image record, then the stack, and reads back 0; lab down does the same"

# #469: "down" waits (bounded) for a snapshot from before a fix to finish BEFORE it deletes the stack (the servers) and before it deletes the snapshot;
# one that is still pending after the wait is left, and "down" still deletes the stack and succeeds.
: > "$T/calls.log"; /bin/rm -f "$T/bfp"
( export DF_FAKE_UP=1 DF_FAKE_BF_PENDING=3 DF_FAKE_BF=snap-0bbbbbbbbbbbbbbb0; run fixer down > "$T/bf.out" 2>&1 ) || fail "down failed with a pending snapshot: $(cat "$T/bf.out")"
polls="$(grep -c "State=='pending'" "$T/calls.log")"; [ "$polls" -ge 4 ] || fail "down read the pending snapshot only $polls times, not until it finished"
first_pending="$(grep -n "State=='pending'" "$T/calls.log" | head -1 | cut -d: -f1)"; stack_del="$(grep -n "cloudformation delete-stack --stack-name defense-factory-lab-fixer" "$T/calls.log" | head -1 | cut -d: -f1)"
[ -n "$stack_del" ] && [ "$first_pending" -lt "$stack_del" ] || fail "down deleted the stack before it looked at the pending snapshot"
grep -q "ec2 delete-snapshot --snapshot-id snap-0bbbbbbbbbbbbbbb0" "$T/calls.log" || fail "the finished snapshot was not deleted"
last_pending="$(grep -n "State=='pending'" "$T/calls.log" | tail -1 | cut -d: -f1)"; snap_del="$(grep -n "ec2 delete-snapshot --snapshot-id snap-0bbbbbbbbbbbbbbb0" "$T/calls.log" | head -1 | cut -d: -f1)"
[ "$last_pending" -lt "$snap_del" ] || fail "the snapshot was deleted before the last pending read"
ok "down waits for a pending before-fix snapshot to finish, before the stack and before the delete"
: > "$T/calls.log"; echo 1000 > "$T/bfp"
( export DF_FAKE_UP=1 DF_FAKE_BF=""; run fixer down > "$T/bf.out" 2>&1 ) || fail "down failed when a snapshot stayed pending: $(cat "$T/bf.out")"
/bin/rm -f "$T/bfp"
! grep -q "ec2 delete-snapshot" "$T/calls.log" || fail "a snapshot that stayed pending was deleted"
grep -q "still pending after the wait" "$T/bf.out" || fail "down did not say that a snapshot was left: $(cat "$T/bf.out")"
ok "a before-fix snapshot still pending after the wait is left, and down goes on"
echo "lab.sh with a fake aws: all checks passed"
