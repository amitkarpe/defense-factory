#!/bin/bash
# Goal 33 M5 (#171): the exit trap of lab/e2e.sh deletes a stack only when this run's own "lab.sh up" created it. Part of ./ci.sh, no AWS call.
# It copies e2e.sh next to a fake lab.sh and a fake aws and stops the run at "up" (exit 1):
#   up refused (the stack already exists, made by another run) -> no "down" call
#   up created the stack (printed "Creating <stack>.") and then failed -> one "down" call
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/lab/tools" "$T/app/src/core" "$T/bin" "$T/console/web"
cp "$LAB_DIR/e2e.sh" "$T/lab/e2e.sh"; cp "$LAB_DIR/labs.json" "$T/lab/labs.json"; cp "$HERE/lab-name.ts" "$T/lab/tools/lab-name.ts"; cp "$LAB_DIR/../app/src/core/labname.ts" "$T/app/src/core/labname.ts"
cp -R "$LAB_DIR/../console/web/e2e" "$T/console/web/e2e"
# Fake aws: the first stack read says there is no stack (as a failed read does); nothing else is needed before "up".
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/aws.log"; exit 255
FAKE
cat > "$T/lab/lab.sh" <<'FAKE'
#!/bin/bash
echo "lab.sh $*" >> "$DF_FAKE/lab.log"
case "$1" in
  up) if [ "$DF_FAKE_UP" = created ]; then echo "Creating $DF_LAB_STACK. Waiting until it is ready..."; echo "ERROR: wait failed" >&2; else echo "ERROR: Stack $DF_LAB_STACK already exists (CREATE_COMPLETE)." >&2; fi; exit 1 ;;
esac
FAKE
# Issue #417 runs the gate and a preflight before "up". This test is about the trap, so both are fakes that succeed.
printf '#!/bin/bash\nexit 0\n' > "$T/bin/npx"
printf '#!/bin/bash\necho "OK: no stuck pattern for goal ${2:-}"\nexit 0\n' > "$T/gate.sh"
chmod +x "$T/bin/aws" "$T/bin/npx" "$T/lab/lab.sh" "$T/gate.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
run() { : > "$T/lab.log"; env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_GATE="$T/gate.sh" DF_FAKE_UP="$1" DF_LAB_NAME=fixer DF_LAB_EVIDENCE_DIR="$T/out" bash "$T/lab/e2e.sh" > "$T/run.out" 2>&1 && rc=0 || rc=$?; }

run refused
[ "$rc" = 1 ] || fail "a refused up did not end the run with exit 1 (exit $rc): $(cat "$T/run.out")"
grep -q "^lab.sh up" "$T/lab.log" || fail "up was not called: $(cat "$T/run.out")"
! grep -q "^lab.sh down" "$T/lab.log" || fail "the trap ran down after a refused up (another run's stack): $(cat "$T/lab.log")"
ok "up refused because the stack already exists: the trap makes no down call and keeps exit 1"

run created
[ "$rc" = 1 ] || fail "a failed up did not end the run with exit 1 (exit $rc): $(cat "$T/run.out")"
[ "$(grep -c "^lab.sh down" "$T/lab.log")" = 1 ] || fail "the trap did not run down once for the stack this run created: $(cat "$T/lab.log")"
ok "up created the stack and then failed: the trap runs down once and keeps exit 1"

# Two runs of one lab right after each other (the same second, the same evidence folder): the refused one must not see the other's "Creating" line.
run created; run refused
[ "$rc" = 1 ] || fail "a refused up after a created one did not end with exit 1 (exit $rc): $(cat "$T/run.out")"
! grep -q "^lab.sh down" "$T/lab.log" || fail "the refused run ran down on the stack of the run before it: $(cat "$T/lab.log")"
[ "$(find "$T/out" -maxdepth 1 -name 'e2e-*' | wc -l | tr -d ' ')" -ge 3 ] || fail "each run did not get its own folder"
ok "a refused up after a run that created the stack: its own folder, no Creating line, no down call"

echo "e2e cleanup with a fake lab.sh: all checks passed"
