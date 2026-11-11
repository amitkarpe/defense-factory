#!/bin/bash
# Lane 1 CI (Goal 19, Issue #73): every check that needs no AWS, in sample mode. Run it before a pull request:
#
#   ./ci.sh                 shell syntax, lab names, lab.sh against a fake aws, tsc, unit tests, build, browser tests
#   DF_CI_PORT=4490         the page port of the browser tests (default 4490; the bridge port above it stays empty)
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
cleanup() { [ -z "$PAGE" ] || kill "$PAGE" 2>/dev/null || true; }
trap cleanup EXIT

say "1/7 Shell syntax"
for f in "$ROOT"/ci.sh "$ROOT"/lab/*.sh "$ROOT"/lab/tools/*.sh; do bash -n "$f"; done

say "2/7 Lab names: each lab in lab/labs.json resolves"
for lab in $(node -e 'console.log(Object.keys(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).labs).join(" "))' "$ROOT/lab/labs.json"); do
  DF_LAB_NAME="$lab" node "$ROOT/lab/tools/lab-name.ts" shell | grep -q "^STACK=defense-factory-lab-$lab$"
done

say "3/7 lab.sh and bridge-role.sh against a fake aws, and every AWS call scoped to its own lab (no AWS call)"
bash "$ROOT/lab/tools/test-own-scope.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-lab-sh.sh" | tee -a "$OUT/lab-sh.log"
bash "$ROOT/lab/tools/test-bridge-role.sh" | tee -a "$OUT/lab-sh.log"

cd "$ROOT/app"
[ -d node_modules ] || { say "    installing the page's packages (npm ci)"; npm ci > "$OUT/npm-ci.log" 2>&1; }

say "4/7 Type check (page and bridge)"
npx tsc -b

say "5/7 Unit tests"
npm test > "$OUT/unit.log" 2>&1 || { tail -40 "$OUT/unit.log"; exit 1; }
say "    $(grep -E '^ℹ (pass|fail)' "$OUT/unit.log" | tr '\n' ' ')"

say "6/7 Build"
npm run build > "$OUT/build.log" 2>&1 || { tail -40 "$OUT/build.log"; exit 1; }

if [ -n "${DF_CI_SKIP_BROWSER:-}" ]; then say "7/7 Skipped: browser tests"; say "Done. Evidence: $OUT"; exit 0; fi
say "7/7 Browser tests, sample mode (page on $PORT, no bridge)"
if curl -fs -o /dev/null "127.0.0.1:$PORT/"; then echo "STOP: port $PORT is in use. Set DF_CI_PORT." >&2; exit 1; fi
DF_PAGE_PORT="$PORT" DF_BRIDGE_PORT="$((PORT + 1))" npx vite > "$OUT/page.log" 2>&1 & PAGE=$!
for _ in $(seq 1 30); do curl -fs -o /dev/null "127.0.0.1:$PORT/" && break; sleep 1; done
curl -fs -o /dev/null "127.0.0.1:$PORT/" || { echo "STOP: the page did not start." >&2; tail -20 "$OUT/page.log" >&2; exit 1; }
DF_E2E_URL="http://127.0.0.1:$PORT" DF_E2E_OUT="$OUT/playwright" npx playwright test > "$OUT/browser.log" 2>&1 || { tail -60 "$OUT/browser.log"; exit 1; }
say "    $(grep -E '^ +[0-9]+ (passed|skipped|failed)' "$OUT/browser.log" | tr -s ' ' | tr '\n' ' ')"
say "Done. Every check passed. Evidence: $OUT"
