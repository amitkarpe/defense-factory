#!/bin/bash
# lab/try-proof.sh (the whole hand trial of Goal B with no hands), part of ./ci.sh. No AWS call, no browser, no real lab.
# The picture table, the people table and the arguments are read from the real files. The run itself uses a copy of the script next to a
# fake lab.sh, a fake hand-trial.sh, a fake aws and a fake Playwright (npx): it proves the order of the steps, that a failed part still
# tears the lab down and still writes STEPS.txt, and that a stack this run did not make is never deleted. The real run is the validator's.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
ROOT="$(dirname "$LAB_DIR")"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# 1. The table: numbered 01.., in order, no repeat, three columns; and the spec uses exactly these pictures.
TSV="$LAB_DIR/try-steps.tsv"; SPEC="$ROOT/console/web/e2e/lab/try-proof.spec.ts"
pics="$(grep -v '^#' "$TSV" | cut -f1)"
n=0
while IFS= read -r pic; do
  n=$((n + 1)); want="$(printf '%02d' "$n")"
  case "$pic" in "$want"-*) ;; *) fail "picture $pic is not number $want in lab/try-steps.tsv" ;; esac
done <<< "$pics"
[ "$(printf '%s\n' "$pics" | sort | uniq -d | wc -l | tr -d ' ')" = 0 ] || fail "a picture name repeats in lab/try-steps.tsv"
[ -z "$(grep -v '^#' "$TSV" | awk -F'\t' 'NF != 3 || $2 == "" || $3 == ""')" ] || fail "a row of lab/try-steps.tsv has not three columns"
used="$(grep -o "shot([a-z]*, '[0-9][0-9]-[a-z0-9-]*')" "$SPEC" | sed "s/.*'\\(.*\\)')/\\1/" | sort -u)"
[ "$used" = "$(printf '%s\n' "$pics" | sort -u)" ] || fail "the spec's pictures differ from the table. Spec: $(echo $used) Table: $(echo $pics)"
ok "the picture table has $n numbered rows, and the spec takes exactly those pictures"

# 2. The people: six names and roles, one test password, printed by the dry plan; no old name in the trial.
# The password is never a literal in the repository: the environment, else ~/.config/defense-factory/trial.env, else a random one.
gen() { printf 'Tst-%s' "$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"; }
rows="Amit ops|Deepika ops|Derek ops|Kishore manager|Jeremy manager|Sarwanand manager"
plan_with() { env -u DF_TRIAL_PASSWORD HOME="$1" ${2:+DF_TRIAL_PASSWORD="$2"} "$LAB_DIR/try-proof.sh" --lab validator; }
mkdir -p "$T/h-env" "$T/h-file/.config/defense-factory" "$T/h-none"
PW_ENV="$(gen)"; PW_FILE="$(gen)"
printf 'DF_TRIAL_PASSWORD=%s\n' "$PW_FILE" > "$T/h-file/.config/defense-factory/trial.env"; chmod 600 "$T/h-file/.config/defense-factory/trial.env"
people_ok() { # people_ok <plan> <password>
  local row
  IFS='|' read -ra list <<< "$rows"
  for row in "${list[@]}"; do
    printf '%s\n' "$1" | grep -Eq "^  ${row% *} +${row#* } .*password $2$" || fail "the plan does not list ${row% *} as ${row#* } with the test password: $1"
  done
}
plan="$(plan_with "$T/h-env" "$PW_ENV")" || fail "the plan (no --run) did not exit 0"
people_ok "$plan" "$PW_ENV"
printf '%s\n' "$plan" | grep -q 'FAKE sign-in' || fail "the plan does not say the sign-in is fake"
plan="$(plan_with "$T/h-file")" || fail "the plan with a password file did not exit 0"
people_ok "$plan" "$PW_FILE"
plan="$(plan_with "$T/h-env" "$PW_ENV")"; people_ok "$plan" "$PW_ENV"   # the environment wins over a file
plan1="$(plan_with "$T/h-none")"; plan2="$(plan_with "$T/h-none")"
pw1="$(printf '%s\n' "$plan1" | sed -n 's/^  Amit .*password //p')"; pw2="$(printf '%s\n' "$plan2" | sed -n 's/^  Amit .*password //p')"
[ "${#pw1}" -ge 8 ] && [ "$pw1" != "$pw2" ] || fail "with no environment and no file the password is not a random one (got '$pw1' and '$pw2')"
people_ok "$plan1" "$pw1"
if grep -Eq 'Ben Tan|Mei Lin|Dev Kumar' "$LAB_DIR/hand-trial.sh" "$LAB_DIR/try-proof.sh" "$SPEC" "$ROOT/docs/foundation/B-try.md"; then fail "an old test person is still named in the trial"; fi
ok "the plan lists Amit, Deepika, Derek (ops) and Kishore, Jeremy, Sarwanand (managers) with one test password: from the environment, else the private file, else a random one; none is in the repository"
# A quote or a line break in the password would break the sourced single-quoted people line of hand-trial.sh: refused, with a reason.
q="$(gen)'$(gen)"
if bad="$(plan_with "$T/h-env" "$q" 2>&1)"; then fail "a password with a single quote was accepted: $bad"; fi
printf '%s' "$bad" | grep -q 'must not contain a single quote' || fail "a password with a single quote was refused without the reason: $bad"
ok "a test password with a single quote is refused, with the reason"

# 3. The arguments: a lab is required; fixer and an unknown lab are refused; the plan starts nothing.
rc=0; "$LAB_DIR/try-proof.sh" > "$T/a.out" 2>&1 || rc=$?; [ "$rc" = 2 ] && grep -q 'name the lab' "$T/a.out" || fail "no --lab was not refused (exit $rc)"
rc=0; "$LAB_DIR/try-proof.sh" --lab fixer --run > "$T/a.out" 2>&1 || rc=$?; [ "$rc" = 2 ] && grep -q "'fixer' is Amit's own" "$T/a.out" || fail "--lab fixer was not refused (exit $rc)"
rc=0; "$LAB_DIR/try-proof.sh" --lab nosuch --run > "$T/a.out" 2>&1 || rc=$?; [ "$rc" = 2 ] || fail "an unknown lab was not refused (exit $rc)"
rc=0; "$LAB_DIR/try-proof.sh" --lab validator --bogus > "$T/a.out" 2>&1 || rc=$?; [ "$rc" = 2 ] || fail "an unknown option was not refused (exit $rc)"
ok "no --lab, --lab fixer, an unknown lab and an unknown option are all refused (exit 2) before anything starts"

# 4. The run, with fakes.
S="$T/tree"; mkdir -p "$S/lab/tools" "$S/app/src/core" "$S/console/web" "$T/bin"
cp "$LAB_DIR/try-proof.sh" "$S/lab/try-proof.sh"; cp "$TSV" "$S/lab/try-steps.tsv"; cp "$LAB_DIR/labs.json" "$S/lab/labs.json"
cp "$HERE/lab-name.ts" "$HERE/test-people.ts" "$S/lab/tools/"; cp "$ROOT/app/src/core/labname.ts" "$S/app/src/core/labname.ts"
cat > "$S/lab/lab.sh" <<'FAKE'
#!/bin/bash
echo "lab.sh $*" >> "$DF_FAKE/lab.log"
case "$1" in
  up) echo "Creating $DF_LAB_STACK. Waiting until it is ready..."; echo CREATE_COMPLETE > "$DF_FAKE/stack" ;;
  down) echo NONE > "$DF_FAKE/stack"; [ -z "${DF_FAKE_FAIL_DOWN:-}" ] || { echo "cleanup failed" >&2; exit 1; } ;;
  fault) if [ "$3" = clear ]; then echo "fault-cleared"; else echo "fault-set"; fi ;;
esac
FAKE
cat > "$S/lab/hand-trial.sh" <<'FAKE'
#!/bin/bash
echo "hand-trial started" >> "$DF_FAKE/lab.log"
printf '%s' "${DF_TRIAL_PASSWORD:-}" > "$DF_FAKE/ht-password"
mkdir -p "$DF_FAKE/ht"; echo '{"people":[]}' > "$DF_FAKE/ht/test-people.json"
echo "  Logs and the people file: $DF_FAKE/ht"
echo "00:00:00 SGT ready: 2 servers online and the scanner has looked. Plant the fault now."
exec sleep 600
FAKE
printf '#!/bin/bash\necho "scanner: on"\nexit 0\n' > "$S/lab/tools/scanner-check.sh"
printf 'print("lab validator: 0 servers left, 0 disks left.")\n' > "$S/lab/tools/teardown-readback.py"
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/aws.log"
case "$*" in *describe-stacks*) cat "$DF_FAKE/stack" ;; *) exit 255 ;; esac
FAKE
# The fake browser test: it makes the pictures of the part it is asked for (1: 01-07, 2: 08-12), or fails that part.
cat > "$T/bin/npx" <<'FAKE'
#!/bin/bash
echo "npx $* | part=$DF_TRY_PART lab=$DF_E2E_LAB port=$DF_CONSOLE_PORT people=$DF_E2E_PEOPLE out=$DF_TRY_OUT" >> "$DF_FAKE/npx.log"
[ "${DF_FAKE_FAIL_PART:-}" = "$DF_TRY_PART" ] && { echo "1 failed"; exit 1; }
trap '[ -z "${DF_FAKE_RO_OUT:-}" ] || chmod 555 "$DF_TRY_OUT"' EXIT
for pic in $(grep -v '^#' "$DF_FAKE/tree/lab/try-steps.tsv" | cut -f1); do
  n="${pic%%-*}"; n=$((10#$n))
  if { [ "$DF_TRY_PART" = 1 ] && [ "$n" -le 7 ]; } || { [ "$DF_TRY_PART" = 2 ] && [ "$n" -ge 8 ]; }; then echo png > "$DF_TRY_OUT/$pic.png"; fi
done
exit 0
FAKE
chmod +x "$S/lab/try-proof.sh" "$S/lab/lab.sh" "$S/lab/hand-trial.sh" "$S/lab/tools/scanner-check.sh" "$T/bin/aws" "$T/bin/npx"
mkdir -p "$S/console/web/e2e/lab"
run() { # run <initial stack state> [fail part]
  /bin/rm -rf "$T/out" "$T/ht"; : > "$T/lab.log"; : > "$T/npx.log"; : > "$T/aws.log"; echo "$1" > "$T/stack"; ln -sfn "$S" "$T/tree"
  env -u BASH_ENV -u DF_TRIAL_PASSWORD PATH="$T/bin:$PATH" DF_FAKE="$T" DF_FAKE_FAIL_PART="${2:-}" DF_TRY_POLL=1 DF_TRY_RETRY=1 HOME="$T/home" \
    bash "$S/lab/try-proof.sh" --lab validator --run --out "$T/out" > "$T/run.out" 2>&1 && rc=0 || rc=$?
}
mkdir -p "$T/home"

run NONE
[ "$rc" = 0 ] || fail "the whole fake run did not exit 0 (exit $rc): $(cat "$T/run.out")"
calls="$(grep -v '^hand-trial' "$T/lab.log" | tr '\n' '|')"
[ "$calls" = "lab.sh up|lab.sh fault a sudo*|lab.sh fault a clear|lab.sh down|" ] || fail "wrong order of lab calls: $calls. Run: $(tail -12 "$T/run.out")"
[ "$(grep -c 'part=' "$T/npx.log")" = 2 ] && grep -q 'part=1' "$T/npx.log" && grep -q 'part=2' "$T/npx.log" || fail "Part 1 and Part 2 were not each run once: $(cat "$T/npx.log")"
grep -q "people=$T/ht/test-people.json" "$T/npx.log" || fail "the browser test did not get the console's people file"
grep -q 'lab=1' "$T/npx.log" && grep -q 'port=4410' "$T/npx.log" || fail "the browser test did not get DF_E2E_LAB=1 and the lab's page port 4410"
grep -q 'playwright test -c playwright.lab.config.ts e2e/lab/try-proof.spec.ts' "$T/npx.log" || fail "the browser test was not started on the lab config and the try-proof spec"
pw="$(sed -n 's/^  Amit .*password //p' "$T/run.out" | head -1)"
[ -n "$pw" ] && [ "$(cat "$T/ht-password")" = "$pw" ] || fail "the console was not given the password that was printed at the start"
ok "the console gets the very password that was printed at the start"
ok "the run makes the lab, starts the console, plants the fault, runs Part 1, clears it, runs Part 2, then deletes the lab, in that order"
grep -q '^Result: PASS' "$T/out/STEPS.txt" || fail "STEPS.txt does not say PASS: $(cat "$T/out/STEPS.txt")"
[ "$(grep -c '^ok  *[0-9][0-9]-.*\.png' "$T/out/STEPS.txt")" = "$n" ] || fail "STEPS.txt does not list $n pictures as ok: $(cat "$T/out/STEPS.txt")"
! grep -q '^MISSING' "$T/out/STEPS.txt" || fail "STEPS.txt lists a missing picture on a good run"
grep -q '0 servers left, 0 disks left' "$T/out/STEPS.txt" || fail "STEPS.txt has no readback"
grep -q 'Step\|Part 1, step 2' "$T/out/STEPS.txt" || fail "STEPS.txt does not map pictures to guide steps"
ok "STEPS.txt says PASS, lists each of the $n pictures with its guide step, and holds the readback"
! grep -q "stack $T" "$T/run.out" && ! grep -qi 'fixer' "$T/lab.log" || fail "the fixer lab was touched"

run NONE 1
[ "$rc" = 1 ] || fail "a failed Part 1 did not exit 1 (exit $rc): $(cat "$T/run.out")"
[ "$(grep -c '^lab.sh down' "$T/lab.log")" = 1 ] || fail "a failed Part 1 did not tear the lab down once: $(cat "$T/lab.log")"
! grep -q 'part=2' "$T/npx.log" || fail "Part 2 ran after Part 1 failed"
grep -q '^Result: FAIL (Part 1 failed' "$T/out/STEPS.txt" || fail "STEPS.txt does not say FAIL and why: $(head -5 "$T/out/STEPS.txt")"
grep -q '^MISSING  *08-clean-read.png' "$T/out/STEPS.txt" || fail "STEPS.txt does not show the later pictures as MISSING"
grep -q '0 servers left, 0 disks left' "$T/out/STEPS.txt" || fail "a failed run did not read the teardown back"
ok "a failed Part 1 stops there, still deletes the lab and reads it back, and STEPS.txt says FAIL with the missing pictures"

run NONE 2
[ "$rc" = 1 ] && [ "$(grep -c '^lab.sh down' "$T/lab.log")" = 1 ] && grep -q 'fault a clear' "$T/lab.log" || fail "a failed Part 2 did not clear, tear down and exit 1 (exit $rc): $(cat "$T/lab.log")"
ok "a failed Part 2 (the fault was already cleared) still tears the lab down and exits 1"

run CREATE_COMPLETE
[ "$rc" = 1 ] || fail "an existing stack was not refused (exit $rc): $(cat "$T/run.out")"
! grep -q '^lab.sh' "$T/lab.log" || fail "a stack this run did not make was touched: $(cat "$T/lab.log")"
! grep -q 'part=' "$T/npx.log" || fail "the browser test ran on a stack this run did not make"
ok "a lab stack that already exists is refused and never deleted"

# lab.sh down that fails after the stack is gone (snapshots, images, the lock): the readback says 0, but the run must still FAIL.
export DF_FAKE_FAIL_DOWN=1; run NONE; unset DF_FAKE_FAIL_DOWN
[ "$rc" = 1 ] && grep -q '^Result: FAIL (lab.sh down failed' "$T/out/STEPS.txt" || fail "a failed lab.sh down did not make the run FAIL (exit $rc): $(head -3 "$T/out/STEPS.txt")"
ok "a lab.sh down that fails still fails the run (exit 1, STEPS.txt says why), though the readback says 0"

# STEPS.txt that cannot be written: the run is not a PASS (as a non-root user the folder can be made read-only).
if [ "$(id -u)" != 0 ]; then
  export DF_FAKE_RO_OUT=1; run NONE; unset DF_FAKE_RO_OUT
  chmod 755 "$T/out"
  [ "$rc" = 1 ] && grep -q 'could not write' "$T/run.out" && ! grep -q 'PASS' "$T/run.out" || fail "a STEPS.txt that cannot be written did not fail the run (exit $rc): $(tail -3 "$T/run.out")"
  ok "a STEPS.txt that cannot be written fails the run, never PASS"
fi

# An --out folder with something in it (an old "Creating <stack>." line) is refused before any lab call.
/bin/rm -rf "$T/out" "$T/ht"; : > "$T/lab.log"; echo NONE > "$T/stack"; mkdir -p "$T/out/logs"; echo "Creating defense-factory-lab-validator. old" > "$T/out/logs/lab-up.log"
env -u BASH_ENV -u DF_TRIAL_PASSWORD PATH="$T/bin:$PATH" DF_FAKE="$T" HOME="$T/home" bash "$S/lab/try-proof.sh" --lab validator --run --out "$T/out" > "$T/run.out" 2>&1 && rc=0 || rc=$?
[ "$rc" = 2 ] && grep -q 'already exists' "$T/run.out" || fail "a --out folder with files was not refused (exit $rc): $(cat "$T/run.out")"
! grep -q '^lab.sh' "$T/lab.log" || fail "a lab call was made with a used --out folder: $(cat "$T/lab.log")"
ok "a --out folder that is not empty is refused before any lab call (no stale ownership line can make a teardown delete another run's stack)"
# A second claim of the same folder (two runs started in the same second get the same default name) is refused, even when it is empty.
/bin/rm -rf "$T/out"; : > "$T/lab.log"; mkdir "$T/out"
env -u BASH_ENV -u DF_TRIAL_PASSWORD PATH="$T/bin:$PATH" DF_FAKE="$T" HOME="$T/home" bash "$S/lab/try-proof.sh" --lab validator --run --out "$T/out" > "$T/run.out" 2>&1 && rc=0 || rc=$?
[ "$rc" = 2 ] && grep -q 'already exists' "$T/run.out" && ! grep -q '^lab.sh' "$T/lab.log" || fail "a second claim of an existing --out folder was not refused before any lab call (exit $rc): $(cat "$T/run.out")"
ok "a folder that is already there (a second claim of the same run folder) is refused, empty or not, before any lab call"

echo "lab/try-proof.sh with a fake lab, aws and browser test: all checks passed"
