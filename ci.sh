#!/bin/bash
# Lane 1 CI (Goal 19, Issue #73): every check that needs no AWS, in sample mode. Run it before a pull request:
#
#   ./ci.sh                 shell syntax, lab names, lab.sh against a fake aws, tsc, unit tests, Floci emulator tests (skipped with one line
#                           when there is no emulator image, docker or aws CLI; docs/discovery/aws-emulator.md), build, browser tests
#   DF_CI_PORT=4490         the first port of the browser tests (default 4490; the ports 4491 to 4494 stay empty: 4493 and 4494 are the bridge and the fake Cognito of the log test;
#                           4497 and 4498 are the console page and the console server of Foundation M1; 4499 and 4500 are the page and server of the second shard of those tests)
#   DF_CI_BROWSER_ARGS=--retries=2   extra Playwright arguments (default none). For a slow box (the Linux Dell is about 7 times slower than the Mac and
#                           misses fixed 5 s waits); a test that passes on a retry is counted as "flaky" in the summary line
#   DF_CI_SKIP_BROWSER=1    no browser tests (they need Google Chrome on this machine)
#   ./ci.sh node-check      stop after the runtime check. The node on PATH must be 24 or newer; this script does not look for another.
#
# This repository started private. The owner's rule for private repositories was to reuse an approved CodeBuild runner path and
# to add no new CI infrastructure; this repository has none yet, so lane 1 is this local script. It makes no AWS call:
# the AWS profile, config and credentials are pointed at nothing, so a call would fail at once.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
export AWS_PROFILE="df-ci-no-aws" AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_EC2_METADATA_DISABLED=true
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN AWS_SECURITY_TOKEN AWS_DEFAULT_PROFILE AWS_ROLE_ARN AWS_WEB_IDENTITY_TOKEN_FILE AWS_CONTAINER_CREDENTIALS_RELATIVE_URI AWS_CONTAINER_CREDENTIALS_FULL_URI

# The caller's node, and no other. A missing or older node stops here, before install, build or tests.
require_supported_node() {
  if ! command -v node >/dev/null 2>&1; then
    echo "STOP: The console server cannot start. Node 24 or newer is needed, and no node is on PATH." >&2
    exit 1
  fi
  local err
  if err=$(
    cd "$ROOT" && node -e '
      import { requireRuntime } from "./console/server/kernel/db.ts";
      try { requireRuntime(); }
      catch (e) { console.error(e.message); process.exit(1); }
    ' 2>&1
  ); then
    return 0
  fi
  # The console's own sentence when it can be loaded. One clear line when this node cannot load it.
  if printf '%s\n' "$err" | grep -q "The console server cannot start"; then printf '%s\n' "$err" >&2
  else echo "STOP: The console server cannot start. Node 24 or newer is needed; this is Node $(node -p process.versions.node 2>/dev/null || echo unknown)." >&2
  fi
  exit 1
}
require_supported_node
if [ "${1:-}" = "node-check" ]; then exit 0; fi

PORT="${DF_CI_PORT:-4490}"
OUT="${DF_CI_OUT:-$HOME/.AGENTS-temp/defense-factory/ci/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$OUT"
# The commit this run tested, read before anything runs: "<sha>" or "<sha>-dirty" (tracked files changed or new files not ignored).
COMMIT="$(git -C "$ROOT" rev-parse HEAD)$([ -z "$(git -C "$ROOT" status --porcelain)" ] || echo -dirty)"
echo "$COMMIT" > "$OUT/commit.txt"
say() { echo "$(TZ=Asia/Singapore date +%H:%M:%S) SGT $*" | tee -a "$OUT/steps.log"; }
SIGNIN_BRIDGE=""
FAKE_COGNITO=""
EMU_DIR="$OUT/emulator"
cleanup() {
  [ -z "$SIGNIN_BRIDGE" ] || kill "$SIGNIN_BRIDGE" 2>/dev/null || true
  [ -z "$FAKE_COGNITO" ] || kill "$FAKE_COGNITO" 2>/dev/null || true
  [ ! -f "$EMU_DIR/port" ] || DF_EMULATOR_DIR="$EMU_DIR" "$ROOT/lab/tools/emulator.sh" down >/dev/null 2>&1 || true
}
trap cleanup EXIT

say "1/7 Shell syntax"
for f in "$ROOT"/ci.sh "$ROOT"/lab/*.sh "$ROOT"/lab/tools/*.sh; do bash -n "$f"; done

# This checkout must not link its node_modules to another checkout: `npm ci` through the link empties the other checkout's
# packages (docs/LESSONS.md, 2026-11-14). Only this checkout is checked: old worktrees of other sessions are not ours to fail on.
for nm in "$ROOT"/node_modules "$ROOT"/app/node_modules "$ROOT"/bridge/node_modules "$ROOT"/console/node_modules "$ROOT"/console/web/node_modules; do
  [ ! -L "$nm" ] || { echo "STOP: $nm is a link. Give this checkout its own packages (npm ci), never a link to another checkout." >&2; exit 1; }
done

say "2/7 Lab names: each lab in lab/labs.json resolves"
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).join(" "))' "$ROOT/lab/labs.json"); do
  DF_LAB_NAME="$lab" node "$ROOT/lab/tools/lab-name.ts" shell | grep -q "^STACK=defense-factory-lab-$lab$"
done

# Step 3's console-steps test loads console/web/vite.config.ts, so a fresh checkout (no node_modules yet, as on a new Linux box) needs these packages first.
[ -d "$ROOT/console/web/node_modules" ] || { say "    installing the console page's packages (npm ci)"; (cd "$ROOT/console/web" && npm ci > "$OUT/npm-ci-console-web.log" 2>&1); }

say "3/7 lab.sh and bridge-role.sh against a fake aws, and every AWS call scoped to its own lab (no AWS call)"
bash "$ROOT/lab/tools/test-own-scope.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-lab-sh.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-ci-node.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-bridge-role.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-lab2.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-tags.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-scanner-check.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-e2e-cleanup.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-e2e-console-steps.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-e2e-gate.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-signin-move.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-trail-readback.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-s3-readback.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-reader-role-denies.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-ai-writes-readback.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-ai-path-snapshot.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-try-proof.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-two-accounts.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-preflight.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-emulator-host.sh" | tee -a "$OUT/lab-sh.log"
node --test "$ROOT/lab/tools/leftovers.test.ts" > "$OUT/leftovers-tests.log" 2>&1 || { tail -40 "$OUT/leftovers-tests.log"; exit 1; }
# Goal G M1 (#545): the exploit intel cache of the bridge, against fixture feeds (no network).
node --test "$ROOT/bridge/intel.test.ts" > "$OUT/intel-tests.log" 2>&1 || { tail -40 "$OUT/intel-tests.log"; exit 1; }

[ -d "$ROOT/bridge/node_modules" ] || { say "    installing the bridge's packages (npm ci)"; (cd "$ROOT/bridge" && npm ci > "$OUT/npm-ci-bridge.log" 2>&1); }
cd "$ROOT/app"
[ -d node_modules ] || { say "    installing the page's packages (npm ci)"; npm ci > "$OUT/npm-ci.log" 2>&1; }

say "4/7 Type check (page and bridge)"
npx tsc -b

say "5/7 Unit tests"
npm test > "$OUT/unit.log" 2>&1 || { tail -40 "$OUT/unit.log"; exit 1; }
say "    $(grep -E '^ℹ (pass|fail)' "$OUT/unit.log" | tr '\n' ' ')"
# Foundation M1 (docs/foundation/M1.md): the console's format check, type check, and contract and kernel tests.
# Its packages are installed again when package-lock.json is newer than the installed set (a slice may add one).
(cd "$ROOT/console" && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; } && npm run ci) > "$OUT/console-unit.log" 2>&1 || { tail -40 "$OUT/console-unit.log"; exit 1; }
say "    console: $(grep -E '^ℹ (pass|fail)' "$OUT/console-unit.log" | tr '\n' ' ')"
# The console page (slice 3b): type check, the unit tests of the grid logic and the data seams, and the real build.
(cd "$ROOT/console/web" && { [ node_modules/.package-lock.json -nt package-lock.json ] || npm ci; } && npm run ci) > "$OUT/console-web.log" 2>&1 || { tail -40 "$OUT/console-web.log"; exit 1; }
say "    console page: $(grep -E '^ℹ (pass|fail)' "$OUT/console-web.log" | tr '\n' ' ')"

say "6/7 Floci emulator tests: the bridge's S3, EC2 and CloudFormation code against a local fake AWS (no real AWS; skipped when there is no emulator)"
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

if [ -n "${DF_CI_SKIP_BROWSER:-}" ]; then say "7/7 Skipped: browser tests"; say "Done. Commit: $COMMIT. Evidence: $OUT"; exit 0; fi
# The REAL bridge starts without AWS (the AWS profile points at nothing) for the log test (P3) below. The old page and its sign-in
# test are gone (Goal 41: the console is the one page; its sign-in test runs in lab/e2e.sh, step 2d). The fake Cognito stays for
# the bridge's own password route.
say "7b/7 The real bridge for the log test (bridge on $((PORT + 3)), fake Cognito on $((PORT + 4)), no AWS)"
SB="$((PORT + 3))"; SC="$((PORT + 4))"
for p in "$SB" "$SC"; do if curl -fs -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
SIGNIN_DIR="$OUT/signin"; mkdir -p "$SIGNIN_DIR"
echo '{"people":[{"name":"Asha Rao","role":"ops","email":"asha@example.test"},{"name":"Mei Tan","role":"manager","email":"mei@example.test"}]}' > "$SIGNIN_DIR/people.json"
export DF_FAKE_COGNITO_CLIENT="fakeclient0000"
export DF_PEOPLE_FILE="$SIGNIN_DIR/people.json" DF_PASSKEY_FILE="$SIGNIN_DIR/passkeys.json" DF_LEDGER_FILE="$SIGNIN_DIR/ledger.jsonl" DF_COGNITO_FILE="$SIGNIN_DIR/cognito.json" DF_COGNITO_ENDPOINT="http://127.0.0.1:$SC/"
(cd "$ROOT" && FAKE_COGNITO_PORT="$SC" FAKE_COGNITO_CLIENT="$DF_FAKE_COGNITO_CLIENT" FAKE_COGNITO_USERS='{"asha@example.test":"Asha-pass-1234","mei@example.test":"Mei-pass-5678","stranger@example.test":"Stranger-pass-9"}' exec node lab/tools/fake-cognito.ts > "$OUT/fake-cognito.log" 2>&1) & FAKE_COGNITO=$!
(cd "$ROOT" && DF_PAGE_PORT="$((PORT + 2))" DF_BRIDGE_PORT="$SB" exec node bridge/server.ts > "$OUT/signin-bridge.log" 2>&1) & SIGNIN_BRIDGE=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null -H "host: localhost:$SB" "127.0.0.1:$SB/api/people" && break; sleep 1; done
curl -fs -o /dev/null -H "host: localhost:$SB" "127.0.0.1:$SB/api/people" || { echo "STOP: the test bridge did not start." >&2; tail -20 "$OUT/signin-bridge.log" >&2; exit 1; }
# Foundation M1, test P3 (docs/foundation/M1.md, section 5.1): this lane's real bridge and a real console server in LIVE read one log
# of 1,200 lines. The old route's 1,000 lines must equal the first 1,000 of the new list. The script writes this lane's own log.
CP="$((PORT + 7))"; CS="$((PORT + 8))"
for p in "$CP" "$CS"; do if curl -s -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
FAKE_AWS="$OUT/console-fake-aws"; mkdir -p "$FAKE_AWS/bin"
printf '#!/bin/sh\necho "$*" >> "%s/calls"\nexit 1\n' "$FAKE_AWS" > "$FAKE_AWS/bin/aws"; chmod +x "$FAKE_AWS/bin/aws"
# Goal E (#533, M3): no push and no pull request either. A fake `gh` counts every call; a `git` wrapper counts only the calls that write or reach out (push, commit, remote, fetch, pull, clone, add) and passes everything else to the real git.
REAL_GIT="$(command -v git)"
printf '#!/bin/sh\necho "$*" >> "%s/calls-gh"\nexit 1\n' "$FAKE_AWS" > "$FAKE_AWS/bin/gh"; chmod +x "$FAKE_AWS/bin/gh"
printf '#!/bin/sh\ncase "$1" in push|commit|remote|fetch|pull|clone|add) echo "$*" >> "%s/calls-git";; esac\nexec "%s" "$@"\n' "$FAKE_AWS" "$REAL_GIT" > "$FAKE_AWS/bin/git"; chmod +x "$FAKE_AWS/bin/git"
(cd "$ROOT" && PATH="$FAKE_AWS/bin:$PATH" DF_BRIDGE_PORT="$SB" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-p3" node console/server/test/p3.ts) > "$OUT/console-p3.log" 2>&1 || { tail -40 "$OUT/console-p3.log"; exit 1; }
say "    $(tail -1 "$OUT/console-p3.log")"
unset DF_PEOPLE_FILE DF_PASSKEY_FILE DF_LEDGER_FILE DF_COGNITO_FILE DF_COGNITO_ENDPOINT DF_FAKE_COGNITO_CLIENT

# Foundation M1 (docs/foundation/M1.md, G1 to G13): the console page as a production build with the test module, against the real
# console server in MOCK with a new database. Playwright starts and stops both. Test A10: a fake `aws` is first on the path for the
# server, the page and the tests, and for the console server of P3 above, and it must count no call.
say "7c/7 Browser tests of the console page (page on $CP, console server on $CS, mock only, a fake aws first on the path)"
for p in "$CP" "$CS"; do if curl -s -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
# Two shards in parallel (each has its own ports, build folder and database, so nothing is shared): ports + 7/+8 and + 9/+10.
C2="$((PORT + 9))"; S2="$((PORT + 10))"
for p in "$C2" "$S2"; do if curl -s -o /dev/null "127.0.0.1:$p/"; then echo "STOP: port $p is in use. Set DF_CI_PORT." >&2; exit 1; fi; done
(cd "$ROOT/console/web" && PATH="$FAKE_AWS/bin:$PATH" DF_FAKE_CALLS="$FAKE_AWS" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-e2e" DF_E2E_OUT="$OUT/playwright-console" npx playwright test --shard=1/2 ${DF_CI_BROWSER_ARGS:-}) > "$OUT/browser-console.log" 2>&1 & SHARD1=$!
(cd "$ROOT/console/web" && PATH="$FAKE_AWS/bin:$PATH" DF_FAKE_CALLS="$FAKE_AWS" DF_CONSOLE_PORT="$C2" DF_CONSOLE_SERVER_PORT="$S2" DF_CONSOLE_DIR="$OUT/console-e2e-2" DF_CONSOLE_OUT="dist/demo-shard2" DF_E2E_OUT="$OUT/playwright-console-2" npx playwright test --shard=2/2 ${DF_CI_BROWSER_ARGS:-}) > "$OUT/browser-console-2.log" 2>&1 & SHARD2=$!
RC1=0; RC2=0; wait "$SHARD1" || RC1=$?; wait "$SHARD2" || RC2=$?
[ "$RC1" = 0 ] || { tail -60 "$OUT/browser-console.log"; exit 1; }
[ "$RC2" = 0 ] || { tail -60 "$OUT/browser-console-2.log"; exit 1; }
cat "$OUT/browser-console-2.log" >> "$OUT/browser-console.log"
if [ -e "$FAKE_AWS/calls" ]; then echo "STOP: the console called aws: $(cat "$FAKE_AWS/calls")" >&2; exit 1; fi
for f in calls-gh calls-git; do if [ -e "$FAKE_AWS/$f" ]; then echo "STOP: the console pushed or opened a pull request ($f): $(cat "$FAKE_AWS/$f")" >&2; exit 1; fi; done
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed|flaky)' "$OUT/browser-console.log" | tr -s ' ' | tr '\n' ' ') aws calls: 0, gh calls: 0, git pushes: 0"
# Goal 41 M1: pilot mode moved from the old page to the console. The same ports, the example inventory, no bridge.
say "7d/7 Browser tests of the console in pilot mode (page on $CP, console server on $CS, the example inventory, no bridge)"
(cd "$ROOT/console/web" && PATH="$FAKE_AWS/bin:$PATH" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-e2e-pilot" DF_E2E_OUT="$OUT/playwright-pilot" npx playwright test -c playwright.pilot.config.ts ${DF_CI_BROWSER_ARGS:-}) > "$OUT/browser-pilot.log" 2>&1 || { tail -60 "$OUT/browser-pilot.log"; exit 1; }
if [ -e "$FAKE_AWS/calls" ]; then echo "STOP: pilot mode called aws: $(cat "$FAKE_AWS/calls")" >&2; exit 1; fi
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed|flaky)' "$OUT/browser-pilot.log" | tr -s ' ' | tr '\n' ' ') aws calls: 0"
# Goal AC (#624): the first walk of a new person (it installs the sample's patches, so it has its own fresh server), and
# a fresh clone that runs the one command the README names.
say "7e/7 The first walk of a new person, from Start here to the proof"
(cd "$ROOT/console/web" && PATH="$FAKE_AWS/bin:$PATH" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" DF_CONSOLE_DIR="$OUT/console-e2e-walk" DF_E2E_OUT="$OUT/playwright-walk" npx playwright test -c playwright.walk.config.ts ${DF_CI_BROWSER_ARGS:-}) > "$OUT/browser-walk.log" 2>&1 || { tail -60 "$OUT/browser-walk.log"; exit 1; }
say "7f/7 A fresh clone and ./try.sh (the README's command)"
grep -qx './try.sh' "$ROOT/README.md" || { echo "STOP: README.md no longer names ./try.sh, the command that is checked here." >&2; exit 1; }
rm -rf "$OUT/fresh"; git clone -q "$ROOT" "$OUT/fresh" && git -C "$OUT/fresh" checkout -q "$(git -C "$ROOT" rev-parse HEAD)"
(cd "$OUT/fresh" && PATH="$FAKE_AWS/bin:$PATH" DF_CONSOLE_PORT="$CP" DF_CONSOLE_SERVER_PORT="$CS" ./try.sh --check) > "$OUT/fresh-clone.log" 2>&1 || { tail -40 "$OUT/fresh-clone.log"; exit 1; }
rm -rf "$OUT/fresh"
if [ -e "$FAKE_AWS/calls" ]; then echo "STOP: the walk or the fresh clone called aws: $(cat "$FAKE_AWS/calls")" >&2; exit 1; fi
say "    the walk passed; the fresh clone answered; aws calls: 0"
say "Done. Every check passed. Commit: $COMMIT. Evidence: $OUT"
