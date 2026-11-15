#!/bin/bash
# Goal 41 slice 5.0 (#271, #323): the console's sign-in check (e2e/lab/signin.spec.ts, signin-password.spec.ts) stays in
# lab/e2e.sh after the old page and its ./ci.sh 7b test were deleted (#325). This reads the files only (no lab, no AWS),
# and ./ci.sh runs it with the other lab checks.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$(dirname "$HERE")")"
WEB="$ROOT/console/web/e2e/lab"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }

# 1. Both sign-in specs are on the console.
for spec in signin signin-password; do
  [ -f "$WEB/$spec.spec.ts" ] || fail "the console has no e2e/lab/$spec.spec.ts: the sign-in check is gone"
done
ok "both sign-in specs are on the console (e2e/lab/signin.spec.ts and signin-password.spec.ts)"

# 2. Each spec runs only when the lab and its own switch are set, as every lab spec does: ./ci.sh's browser lane (no
#    lab) never runs them, and lab/e2e.sh never runs them without DF_E2E_SIGNIN.
for spec in signin signin-password; do
  grep -q 'test.skip(!LAB' "$WEB/$spec.spec.ts" || fail "e2e/lab/$spec.spec.ts does not gate on LAB (DF_E2E_LAB=1)"
  grep -q 'DF_E2E_SIGNIN' "$WEB/$spec.spec.ts" || fail "e2e/lab/$spec.spec.ts does not gate on DF_E2E_SIGNIN"
done
ok "both twins gate on DF_E2E_LAB=1 and DF_E2E_SIGNIN"

# 3. The console lab run carries the step: its own passkey file for the bridge (so a test never registers a passkey in
#    the owner's real keys), the two one-time codes (the console's own source starts no program, A10), and the step
#    behind DF_E2E_SIGNIN=1.
grep -q 'export DF_PASSKEY_FILE="\$OUT/passkeys.json"' "$ROOT/lab/e2e.sh" \
  || fail "lab/e2e.sh gives the console run no passkey file of its own: the sign-in step would write the owner's keys"
grep -q 'DF_E2E_CODE_BEN' "$ROOT/lab/e2e.sh" && grep -q 'DF_E2E_CODE_MEI' "$ROOT/lab/e2e.sh" \
  || fail "lab/e2e.sh asks for no one-time codes: e2e/lab/signin.spec.ts cannot register a passkey"
grep -q 'DF_E2E_SIGNIN=1' "$ROOT/lab/e2e.sh" \
  || fail "lab/e2e.sh never runs the console sign-in step (DF_E2E_SIGNIN=1)"
grep -q 'DF_E2E_CODE_BEN' "$WEB/signin.spec.ts" \
  || fail "e2e/lab/signin.spec.ts takes no one-time code from the run (DF_E2E_CODE_BEN)"
ok "lab/e2e.sh gives its console bridge its own passkey file, asks for two codes and runs the step when DF_E2E_SIGNIN=1"

echo "the console sign-in check is in place: all checks passed"
