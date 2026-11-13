#!/bin/bash
# Lane 1 CI (Goal 19, Issue #73): every check that needs no AWS, in sample mode. Run it before a pull request:
#
#   ./ci.sh                 shell syntax, lab names, lab.sh against a fake aws, tsc, unit tests, Floci emulator tests (skipped with one line
#                           when there is no emulator image, docker or aws CLI; docs/discovery/aws-emulator.md), build, browser tests
#   DF_CI_PORT=4490         the page port of the browser tests (default 4490; the ports 4491 to 4494 stay empty: 4492 to 4494 are the sign-in test's page, bridge and fake Cognito;
#                           4496 is the Estate server; 4497 and 4498 are the console page and the console server of Foundation M1)
#   DF_CI_SKIP_BROWSER=1    no browser tests (they need Google Chrome on this machine)
#
# The repository is private. The owner's rule for private repositories is to reuse an approved CodeBuild runner path and
# to add no new CI infrastructure; this repository has none yet, so lane 1 is this local script. It makes no AWS call:
# the AWS profile, config and credentials are pointed at nothing, so a call would fail at once.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
export AWS_PROFILE="df-ci-no-aws" AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_EC2_METADATA_DISABLED=true
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
PORT="${DF_CI_PORT:-4490}"
OUT="${DF_CI_OUT:-$HOME/.AGENTS-temp/defense-factory/ci/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$OUT"
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*" | tee -a "$OUT/steps.log"; }
PAGE=""
ESTATE=""
SIGNIN_BRIDGE=""
SIGNIN_PAGE=""
FAKE_COGNITO=""
EMU_DIR="$OUT/emulator"
cleanup() {
  [ -z "$ESTATE" ] || kill "$ESTATE" 2>/dev/null || true
  [ -z "$PAGE" ] || kill "$PAGE" 2>/dev/null || true
  [ -z "$SIGNIN_BRIDGE" ] || kill "$SIGNIN_BRIDGE" 2>/dev/null || true
  [ -z "$SIGNIN_PAGE" ] || kill "$SIGNIN_PAGE" 2>/dev/null || true
  [ -z "$FAKE_COGNITO" ] || kill "$FAKE_COGNITO" 2>/dev/null || true
  [ ! -f "$EMU_DIR/port" ] || DF_EMULATOR_DIR="$EMU_DIR" "$ROOT/lab/tools/emulator.sh" down >/dev/null 2>&1 || true
}
trap cleanup EXIT

say "1/8 Shell syntax"
for f in "$ROOT"/ci.sh "$ROOT"/lab/*.sh "$ROOT"/lab/tools/*.sh; do bash -n "$f"; done

say "2/8 Lab names: each lab in lab/labs.json resolves"
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).join(" "))' "$ROOT/lab/labs.json"); do
  DF_LAB_NAME="$lab" node "$ROOT/lab/tools/lab-name.ts" shell | grep -q "^STACK=defense-factory-lab-$lab$"
done

say "3/8 lab.sh and bridge-role.sh against a fake aws, and every AWS call scoped to its own lab (no AWS call)"
bash "$ROOT/lab/tools/test-own-scope.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-lab-sh.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-bridge-role.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-tags.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-scanner-check.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-e2e-cleanup.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-trail-readback.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-s3-readback.sh" | tee -a "$OUT/lab-sh.log"
node --test "$ROOT/lab/tools/leftovers.test.ts" > "$OUT/leftovers-tests.log" 2>&1 || { tail -40 "$OUT/leftovers-tests.log"; exit 1; }

[ -d "$ROOT/bridge/node_modules" ] || { say "    installing the bridge's packages (npm ci)"; (cd "$ROOT/bridge" && npm ci > "$OUT/npm-ci-bridge.log" 2>&1); }
cd "$ROOT/app"
[ -d node_modules ] || { say "    installing the page's packages (npm ci)"; npm ci > "$OUT/npm-ci.log" 2>&1; }

say "4/8 Type check (page and bridge)"
npx tsc -b

say "5/8 Unit tests"
(cd "$ROOT/server" && { [ -d node_modules ] || npm ci; } && npm run check && npm test) > "$OUT/estate-unit.log" 2>&1 || { tail -40 "$OUT/estate-unit.log"; exit 1; }
npm test > "$OUT/unit.log" 2>&1 || { tail -40 "$OUT/unit.log"; exit 1; }
say "    $(grep -E '^ℹ (pass|fail)' "$OUT/unit.log" | tr '\n' ' ')"
# Foundation M1 (docs/foundation/M1.md): the console's format check, type check, and contract and kernel tests.
# Its packages are installed again when package-lock.json is newer than the installed set (a slice may add one).
(cd "$ROOT/console" && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; } && npm run ci) > "$OUT/console-unit.log" 2>&1 || { tail -40 "$OUT/console-unit.log"; exit 1; }
say "    console: $(grep -E '^ℹ (pass|fail)' "$OUT/console-unit.log" | tr '\n' ' ')"
# The console page (slice 3b): type check, the unit tests of the grid logic and the data seams, and the real build.
(cd "$ROOT/console/web" && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; } && npm run ci) > "$OUT/console-web.log" 2>&1 || { tail -40 "$OUT/console-web.log"; exit 1; }
say "    console page: $(grep -E '^ℹ (pass|fail)' "$OUT/console-web.log" | tr '\n' ' ')"

say "6/8 Floci emulator tests: the bridge's S3, EC2 and CloudFormation code and the lesson set against a local fake AWS (no real AWS; skipped when there is no emulator)"
if SKIP="$("$ROOT/lab/tools/emulator.sh" check 2>&1)"; then
  export DF_EMULATOR_DIR="$EMU_DIR"
  "$ROOT/lab/tools/emulator.sh" up > "$OUT/emulator-up.log" 2>&1 || { cat "$OUT/emulator-up.log"; exit 1; }
  # One file at a time: the files share one emulator, and the disk count of the EC2 test must not see the disk of the lessons test (Issue #144 run).
  node --test --test-concurrency=1 "$ROOT"/lab/tools/emulator-*.test.ts > "$OUT/emulator-tests.log" 2>&1 || { tail -60 "$OUT/emulator-tests.log"; exit 1; }
  "$ROOT/lab/tools/emulator.sh" down > /dev/null
  unset DF_EMULATOR_DIR
  say "    $(grep -E '^ℹ (pass|fail)' "$OUT/emulator-tests.log" | tr '\n' ' ')"
else
  say "    $SKIP"
fi

say "7/8 Build"
export VITE_DF_ESTATE_URL="http://127.0.0.1:$((PORT + 6))"
npm run build > "$OUT/build.log" 2>&1 || { tail -40 "$OUT/build.log"; exit 1; }

if [ -n "${DF_CI_SKIP_BROWSER:-}" ]; then say "8/8 Skipped: browser tests"; say "Done. Evidence: $OUT"; exit 0; fi
say "8/8 Browser tests, sample mode (page on $PORT, no bridge)"
if curl -fs -o /dev/null "127.0.0.1:$((PORT + 6))/estate/health"; then echo "STOP: Estate port is in use." >&2; exit 1; fi
(cd "$ROOT/server" && DF_ESTATE_PORT="$((PORT + 6))" DF_ESTATE_ORIGIN="http://127.0.0.1:$PORT" DF_ESTATE_DB="$OUT/estate.sqlite" exec node index.ts > "$OUT/estate.log" 2>&1) & ESTATE=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "127.0.0.1:$((PORT + 6))/estate/health" && break; sleep 1; done
curl -fs -o /dev/null "127.0.0.1:$((PORT + 6))/estate/health" || { echo "STOP: Estate did not start." >&2; exit 1; }
if curl -fs -o /dev/null "127.0.0.1:$PORT/"; then echo "STOP: port $PORT is in use. Set DF_CI_PORT." >&2; exit 1; fi
DF_PAGE_PORT="$PORT" DF_BRIDGE_PORT="$((PORT + 1))" npx vite > "$OUT/page.log" 2>&1 & PAGE=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "127.0.0.1:$PORT/" && break; sleep 1; done
curl -fs -o /dev/null "127.0.0.1:$PORT/" || { echo "STOP: the page did not start." >&2; tail -20 "$OUT/page.log" >&2; exit 1; }
DF_E2E_URL="http://127.0.0.1:$PORT" DF_E2E_OUT="$OUT/playwright" npx playwright test > "$OUT/browser.log" 2>&1 || { tail -60 "$OUT/browser.log"; exit 1; }
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed)' "$OUT/browser.log" | tr -s ' ' | tr '\n' ' ')"

# Goal 27 (Issue #151): real sign-in with passkeys. The REAL bridge starts without AWS (the AWS profile points at nothing), the page is
# opened as localhost (a passkey is tied to that name), and two browser windows act as two people with a virtual passkey each.
# Goal 28 (Issue #166): the same bridge also takes an e-mail and a password; a fake Cognito (lab/tools/fake-cognito.ts, no AWS) answers for them.
say "8b/8 Browser test of the real sign-in, two people (page on $((PORT + 2)), bridge on $((PORT + 3)), fake Cognito on $((PORT + 4)), no AWS)"
SP="$((PORT + 2))"; SB="$((PORT + 3))"; SC="$((PORT + 4))"
for p in "$SP" "$SB" "$SC"; do if curl -fs -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
SIGNIN_DIR="$OUT/signin"; mkdir -p "$SIGNIN_DIR"
echo '{"people":[{"name":"Asha Rao","role":"ops","email":"asha@example.test"},{"name":"Mei Tan","role":"manager","email":"mei@example.test"}]}' > "$SIGNIN_DIR/people.json"
export DF_FAKE_COGNITO_CLIENT="fakeclient0000"
# The Cognito file is written by the password test itself and removed after it: with no file, password sign-in is off.
export DF_PEOPLE_FILE="$SIGNIN_DIR/people.json" DF_PASSKEY_FILE="$SIGNIN_DIR/passkeys.json" DF_LEDGER_FILE="$SIGNIN_DIR/ledger.jsonl" DF_COGNITO_FILE="$SIGNIN_DIR/cognito.json" DF_COGNITO_ENDPOINT="http://127.0.0.1:$SC/"
(cd "$ROOT" && FAKE_COGNITO_PORT="$SC" FAKE_COGNITO_CLIENT="$DF_FAKE_COGNITO_CLIENT" FAKE_COGNITO_USERS='{"asha@example.test":"Asha-pass-1234","mei@example.test":"Mei-pass-5678","stranger@example.test":"Stranger-pass-9"}' exec node lab/tools/fake-cognito.ts > "$OUT/fake-cognito.log" 2>&1) & FAKE_COGNITO=$!
(cd "$ROOT" && DF_PAGE_PORT="$SP" DF_BRIDGE_PORT="$SB" exec node bridge/server.ts > "$OUT/signin-bridge.log" 2>&1) & SIGNIN_BRIDGE=$!
DF_PAGE_PORT="$SP" DF_BRIDGE_PORT="$SB" npx vite > "$OUT/signin-page.log" 2>&1 & SIGNIN_PAGE=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "127.0.0.1:$SP/" && curl -fs -o /dev/null -H "host: localhost:$SB" "127.0.0.1:$SB/api/people" && break; sleep 1; done
curl -fs -o /dev/null -H "host: localhost:$SB" "127.0.0.1:$SB/api/people" || { echo "STOP: the sign-in test bridge did not start." >&2; tail -20 "$OUT/signin-bridge.log" >&2; exit 1; }
DF_PAGE_PORT="$SP" DF_BRIDGE_PORT="$SB" DF_E2E_SIGNIN=1 DF_E2E_URL="http://localhost:$SP" DF_E2E_OUT="$OUT/playwright-signin" npx playwright test e2e/signin.spec.ts e2e/signin-password.spec.ts > "$OUT/browser-signin.log" 2>&1 || { tail -60 "$OUT/browser-signin.log"; exit 1; }
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed)' "$OUT/browser-signin.log" | tr -s ' ' | tr '\n' ' ')"
# Foundation M1, test P3 (docs/foundation/M1.md, section 5.1): this lane's real bridge and a real console server in LIVE read one log
# of 1,200 lines. The old route's 1,000 lines must equal the first 1,000 of the new list. The script writes this lane's own log.
CP="$((PORT + 7))"; CS="$((PORT + 8))"
for p in "$CP" "$CS"; do if curl -s -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
FAKE_AWS="$OUT/console-fake-aws"; mkdir -p "$FAKE_AWS/bin"
printf '#!/bin/sh\necho "$*" >> "%s/calls"\nexit 1\n' "$FAKE_AWS" > "$FAKE_AWS/bin/aws"; chmod +x "$FAKE_AWS/bin/aws"
(cd "$ROOT" && PATH="$FAKE_AWS/bin:$PATH" DF_BRIDGE_PORT="$SB" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-p3" node console/server/test/p3.ts) > "$OUT/console-p3.log" 2>&1 || { tail -40 "$OUT/console-p3.log"; exit 1; }
say "    $(tail -1 "$OUT/console-p3.log")"
unset DF_PEOPLE_FILE DF_PASSKEY_FILE DF_LEDGER_FILE DF_COGNITO_FILE DF_COGNITO_ENDPOINT DF_FAKE_COGNITO_CLIENT

# Foundation M1 (docs/foundation/M1.md, G1 to G13): the console page as a production build with the test module, against the real
# console server in MOCK with a new database. Playwright starts and stops both. Test A10: a fake `aws` is first on the path for the
# server, the page and the tests, and for the console server of P3 above, and it must count no call.
say "8c/8 Browser tests of the console page (page on $CP, console server on $CS, mock only, a fake aws first on the path)"
for p in "$CP" "$CS"; do if curl -s -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
(cd "$ROOT/console/web" && PATH="$FAKE_AWS/bin:$PATH" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-e2e" DF_E2E_OUT="$OUT/playwright-console" npx playwright test) > "$OUT/browser-console.log" 2>&1 || { tail -60 "$OUT/browser-console.log"; exit 1; }
if [ -e "$FAKE_AWS/calls" ]; then echo "STOP: the console called aws: $(cat "$FAKE_AWS/calls")" >&2; exit 1; fi
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed)' "$OUT/browser-console.log" | tr -s ' ' | tr '\n' ' ') aws calls: 0"
say "Done. Every check passed. Evidence: $OUT"
