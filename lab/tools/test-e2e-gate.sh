#!/bin/bash
# Goal 42 slice 5.3 (Issue #417, manager#62 parts a and c). No AWS, no lab, no port.
#
# lab/e2e.sh asks the gate before its first AWS call. A fake gate that exits 1 stops the run with the gate's own STOP
# line. A fake that exits 0 goes on, through the preflight, to that first call. DF_E2E_PREFLIGHT_ONLY=1 stops after the
# preflight and exits 0. A missing gate file stops in one line. The real gate.sh is not changed and not required here.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
REPO="$(dirname "$LAB_DIR")"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

mkdir -p "$T/lab/tools" "$T/bin" "$T/console/web" "$T/app/src/core"
cp "$LAB_DIR/e2e.sh" "$T/lab/e2e.sh"; cp "$LAB_DIR/labs.json" "$T/lab/labs.json"
cp "$HERE/lab-name.ts" "$T/lab/tools/lab-name.ts"; cp "$REPO/app/src/core/labname.ts" "$T/app/src/core/labname.ts"
cp -R "$REPO/console/web/e2e" "$T/console/web/e2e"

# The only aws on PATH. It records the call and succeeds with no answer, so a run that gets past the gate stops at
# "servers already exist" — after the first AWS call, and no further.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/aws.log"
exit 0
FAKE
# Preflight's compiler and MOCK suite. Recording them is the proof they were asked; this test opens no port.
cat > "$T/bin/npx" <<'FAKE'
#!/bin/bash
# The ports travel in the environment. A MOCK run that omits them falls back to 4477 and 4478, which every lab would share.
echo "npx $*${DF_CONSOLE_PORT:+ port=$DF_CONSOLE_PORT server=${DF_CONSOLE_SERVER_PORT:-}}${DF_CONSOLE_OUT:+ out=$DF_CONSOLE_OUT}" >> "$DF_FAKE/npx.log"
exit 0
FAKE
cat > "$T/gate.sh" <<'FAKE'
#!/bin/bash
echo "$*" >> "$DF_FAKE/gate.log"
if [ "${GATE_STOP:-}" = 1 ]; then
  echo "STOP: 2 fails of kind \"spec-slip\" in goal ${2:-} with no approach change. Write one (record change) and build it first."
  exit 1
fi
echo "OK: no stuck pattern for goal ${2:-}"
exit 0
FAKE
chmod +x "$T/bin/aws" "$T/bin/npx" "$T/gate.sh"

# Extra NAME=value arguments override the defaults below. -u drops a value left in this shell by an earlier run.
run() { : > "$T/aws.log"; : > "$T/npx.log"; : > "$T/gate.log"
  env -u BASH_ENV -u DF_E2E_PREFLIGHT_ONLY -u GATE_STOP -u DF_E2E_SKIP_NOTICES -u DF_E2E_SIGNIN \
    PATH="$T/bin:$PATH" DF_FAKE="$T" DF_GATE="$T/gate.sh" DF_LAB_NAME=fixer DF_LAB_EVIDENCE_DIR="$T/out" \
    "$@" bash "$T/lab/e2e.sh" > "$T/run.out" 2>&1 && rc=0 || rc=$?; }

STOP='STOP: 2 fails of kind "spec-slip" in goal 42 with no approach change. Write one (record change) and build it first.'

run GATE_STOP=1
[ "$rc" = 1 ] || fail "a gate STOP did not stop the run (exit $rc): $(tail -5 "$T/run.out")"
grep -qx "$STOP" "$T/run.out" || fail "the run did not print the gate's own line, and only that line: $(cat "$T/run.out")"
[ ! -s "$T/aws.log" ] || fail "a gate STOP still called AWS: $(cat "$T/aws.log")"
[ ! -s "$T/npx.log" ] || fail "a gate STOP still ran the preflight: $(cat "$T/npx.log")"
grep -qx "check 42" "$T/gate.log" || fail "the gate was not asked to check goal 42: $(cat "$T/gate.log")"
ok "a gate that exits 1 stops the run before any AWS call, with the gate's own STOP line"

run
[ "$rc" = 1 ] || fail "a passing gate did not go on to the stack check (exit $rc): $(tail -5 "$T/run.out")"
grep -q "STOP: lab servers already exist" "$T/run.out" || fail "a passing gate did not reach the stack check: $(tail -5 "$T/run.out")"
grep -q "cloudformation describe-stacks" "$T/aws.log" || fail "a passing gate made no AWS call: $(cat "$T/aws.log")"
grep -qx "npx tsc --pretty false" "$T/npx.log" || fail "the preflight did not compile: $(cat "$T/npx.log")"
grep -qx "npx playwright test port=4420 server=4428 out=dist/demo-fixer" "$T/npx.log" || fail "the MOCK suite did not use this lab's ports and build folder: $(cat "$T/npx.log")"
ok "a gate that exits 0 runs the preflight on this lab's ports and build folder, then the first AWS call"

run DF_E2E_PREFLIGHT_ONLY=1
[ "$rc" = 0 ] || fail "preflight only did not exit 0 (exit $rc): $(tail -5 "$T/run.out")"
[ ! -s "$T/aws.log" ] || fail "preflight only called AWS: $(cat "$T/aws.log")"
expected="people notices outcomes intake failure critical-decline critical restart fix memory pairs memory-tools scanner earned loop loop loop fleet ways ways rules s3 containers functions costs patching images images trail"
got="$(grep '^step ' "$T/run.out" | sed -E 's/^step ([^:]+):.*/\1/' | tr '\n' ' ' | sed 's/ $//')"
[ "$got" = "$expected" ] || fail "the preflight listed the wrong steps.
  expected: $expected
  actual:   $got"
grep -qx "step people: e2e/lab/people.spec.ts, needs: (none in the header)" "$T/run.out" \
  || fail "a step with no needs line was not said plainly: $(grep '^step people:' "$T/run.out")"
grep -q "^step rules: e2e/lab/rules.spec.ts, needs: .*It needs Prowler" "$T/run.out" \
  || fail "the rules step did not show the first needs line of its header: $(grep '^step rules:' "$T/run.out")"
grep -q "^step signin:" "$T/run.out" && fail "sign-in is opt-in and was listed on the default run"
grep -q "^step mailbox:" "$T/run.out" && fail "mailbox is not a step of this run and was listed"
grep -qx "npx tsc --pretty false" "$T/npx.log" || fail "preflight only did not compile"
grep -qx "npx playwright test port=4420 server=4428 out=dist/demo-fixer" "$T/npx.log" || fail "preflight only did not use this lab's ports and build folder: $(cat "$T/npx.log")"
ok "preflight only lists the steps the default run will call, with each spec and its needs line, then exits 0 with no AWS call"

run DF_E2E_PREFLIGHT_ONLY=1 DF_LAB_NAME=worker1
[ "$rc" = 0 ] || fail "a second lab's preflight did not exit 0 (exit $rc): $(tail -5 "$T/run.out")"
grep -qx "npx playwright test port=4400 server=4408 out=dist/demo-worker1" "$T/npx.log" \
  || fail "a second lab did not get its own ports and build folder: $(cat "$T/npx.log")"
ok "two labs get two build folders: fixer is dist/demo-fixer, worker1 is dist/demo-worker1"

run DF_E2E_PREFLIGHT_ONLY=1 DF_E2E_SKIP_NOTICES=1
grep -q "^step notices:" "$T/run.out" && fail "a skipped notices step was still listed"
grep -q "^step people:" "$T/run.out" || fail "the people step was dropped with the notices skip"
ok "a step switched off is left off the preflight list"

run DF_GATE="$T/no-such-gate.sh"
[ "$rc" = 1 ] || fail "a missing gate did not stop the run (exit $rc): $(cat "$T/run.out")"
grep -qx "STOP: the gate is not there ($T/no-such-gate.sh). An expensive run does not start blind." "$T/run.out" \
  || fail "a missing gate did not stop in one line: $(cat "$T/run.out")"
[ ! -s "$T/aws.log" ] || fail "a missing gate still called AWS: $(cat "$T/aws.log")"
ok "a missing gate stops the run in one line, before any AWS call"

# The folder is chosen in vite.config.ts, which is what empties it. Passing the name is not enough.
out_of() {
  (cd "$REPO" && env -u DF_CONSOLE_OUT ${1:+DF_CONSOLE_OUT="$1"} DF_CONSOLE_DEMO=1 \
    node --experimental-strip-types --input-type=module -e '
      import { demoOutDir } from "./console/web/vite.config.ts";
      process.stdout.write(demoOutDir(process.env) + "\n");
    ')
}
[ "$(out_of)" = "dist/demo" ] || fail "an unset DF_CONSOLE_OUT did not keep dist/demo: $(out_of)"
[ "$(out_of dist/demo-fixer)" = "dist/demo-fixer" ] || fail "fixer did not get its own folder"
[ "$(out_of dist/demo-worker1)" = "dist/demo-worker1" ] || fail "worker1 did not get its own folder"
if out_of 'dist/demo' >/dev/null 2>"$T/bad.err"; then fail "the shared dist/demo was accepted as a lab folder"; fi
if out_of 'dist/demo-fixer/../../tmp' >/dev/null 2>"$T/bad.err"; then fail "a path outside dist/demo-<lab> was accepted"; fi
grep -q 'DF_CONSOLE_OUT must be dist/demo-' "$T/bad.err" || fail "a bad folder was not refused in one line: $(cat "$T/bad.err")"
ok "vite writes a lab preflight to dist/demo-<lab>, keeps dist/demo for the CI lane, and refuses any other folder"

echo "lab/e2e.sh gate and preflight, with a fake gate and no AWS call: all checks passed"
