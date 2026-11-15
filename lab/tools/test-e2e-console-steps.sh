#!/bin/bash
# Goal 41 M3 slice 3.1 (#271, #317): a console run of lab/e2e.sh takes a step off its "not on the console yet" list
# exactly when that step's console spec is there. A step skipped by accident, or one that could run and is skipped
# anyway, is a step the whole loop proves nothing about. Part of ./ci.sh, no AWS call.
#
# It copies e2e.sh next to a fake aws and a fake lab.sh. The fake lab.sh writes the run's skip list (empty now that every
# step has a console spec) and stops the run at "up" (exit 1); the console branch sets that list before the first AWS
# call, so nothing else is needed.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB_DIR="$(dirname "$HERE")"
WEB="$(dirname "$LAB_DIR")/console/web"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
mkdir -p "$T/lab/tools" "$T/app/src/core" "$T/bin"
cp "$LAB_DIR/e2e.sh" "$T/lab/e2e.sh"; cp "$LAB_DIR/labs.json" "$T/lab/labs.json"; cp "$HERE/lab-name.ts" "$T/lab/tools/lab-name.ts"; cp "$LAB_DIR/../app/src/core/labname.ts" "$T/app/src/core/labname.ts"
# Fake aws: every read fails, so the run sees no stack and calls "up". The fake is proven by its own log line.
cat > "$T/bin/aws" <<'FAKE'
#!/bin/bash
echo "aws $*" >> "$DF_FAKE/aws.log"; exit 255
FAKE
# Fake lab.sh: writes the run's skip list (the only thing this test reads) and stops the run with exit 1.
cat > "$T/lab/lab.sh" <<'FAKE'
#!/bin/bash
if [ "$1" = up ]; then env | grep '^DF_E2E_SKIP_' | sort > "$DF_FAKE/skip.txt" || true; fi
echo "ERROR: stop here, this is the fake lab.sh" >&2
exit 1
FAKE
chmod +x "$T/bin/aws" "$T/lab/lab.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# Every browser step of lab/e2e.sh, as "<the skip variable of the step>:<its console spec>" (pw() maps e2e/<name>.spec.ts
# to e2e/lab/<name>.spec.ts). A step that the script runs always (the main fix, the memory, the source step, the people
# step) has no skip variable and is not on this list.
STEPS="NOTICES:notices OUTCOMES:outcomes INTAKE:intake FAILURE:failure CRITICAL:critical RESTART:restart MEMORY:memory
PAIRS:pairs SCANNER:scanner WAYS:ways TRAIL:trail RULES:rules PATCHING:patching
EARNED:earned LOOP:loop FLEET:fleet S3:s3 CONTAINERS:containers-lab FUNCTIONS:functions-lab COSTS:costs IMAGES:images"

env -u BASH_ENV PATH="$T/bin:$PATH" DF_FAKE="$T" DF_LAB_NAME=fixer DF_LAB_EVIDENCE_DIR="$T/out" DF_E2E_PAGE=console \
  bash "$T/lab/e2e.sh" > "$T/run.out" 2>&1 && fail "the run did not stop at the fake up: $(cat "$T/run.out")"
grep -q "^aws cloudformation describe-stacks" "$T/aws.log" || fail "the run made no stack read: $(cat "$T/run.out")"
[ -f "$T/skip.txt" ] || fail "the run never wrote its skip list: $(cat "$T/run.out")"
ok "the console run reached its first AWS call with its skip list (fake aws: $(wc -l < "$T/aws.log" | tr -d ' ') calls)"

grep -qx "DF_E2E_SKIP_RULES=1" "$T/skip.txt" && fail "the console run still skips the rule checks: $(cat "$T/skip.txt")"
grep -qx "DF_E2E_SKIP_PATCHING=1" "$T/skip.txt" && fail "the console run still skips weekly patching: $(cat "$T/skip.txt")"
grep -qx "DF_E2E_SKIP_LOOP=1" "$T/skip.txt" && fail "the console run still skips the four-server loop: $(cat "$T/skip.txt")"
ok "the rule checks, weekly patching and the four-server loop are not skipped: their steps run on the console"

# The one rule: a step is skipped exactly when its console spec is not there yet.
for pair in $STEPS; do
  step="${pair%%:*}"; spec="${pair#*:}"
  if grep -qx "DF_E2E_SKIP_$step=1" "$T/skip.txt"; then
    [ ! -f "$WEB/e2e/lab/$spec.spec.ts" ] \
      || fail "the console run skips $step, but e2e/lab/$spec.spec.ts is there: take the step off the list in e2e.sh"
  else
    [ -f "$WEB/e2e/lab/$spec.spec.ts" ] \
      || fail "the console run runs $step, but e2e/lab/$spec.spec.ts is not there: the step is skipped in silence"
  fi
done
ok "every step the run skips has no console spec, and every step it runs has one ($(echo $STEPS | wc -w | tr -d ' ') steps)"

echo "console steps of e2e.sh with a fake lab.sh: all checks passed"
