#!/bin/bash
# Goal 39: real lab S3, fake Cognito test identities, real bridge sessions and browser.
# No EC2, IAM, objects or paid services are created. Estimated request cost below USD 0.05.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ "${DF_ESTATE_LIVE_PROOF:-}" = 1 ] || { echo 'Set DF_ESTATE_LIVE_PROOF=1 for the real lab test.' >&2; exit 1; }
export DF_LAB_PROFILE=lab AWS_PROFILE=lab DF_BRIDGE_ROLE=off DF_LAB_NAME=main DF_LAB_OWNER=g39-estate
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
export DF_PAGE_PORT=4710 DF_BRIDGE_PORT=4711 DF_ESTATE_PORT=4716
export DF_ESTATE_PROOF_OUT="${DF_ESTATE_PROOF_OUT:-$HOME/.AGENTS-temp/defense-factory/g39-live/$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S-SGT)}"
OUT="$DF_ESTATE_PROOF_OUT"; mkdir -p "$OUT"
export DF_ESTATE_DB="$OUT/estate.sqlite" DF_ESTATE_TOKEN_FILE="$OUT/live-token" DF_ESTATE_ORIGIN=http://localhost:4710 DF_ESTATE_TEST=1
export DF_PEOPLE_FILE="$OUT/people.json" DF_COGNITO_FILE="$OUT/cognito.json" DF_PASSKEY_FILE="$OUT/passkeys.json" DF_LEDGER_FILE="$OUT/ledger.jsonl"
export DF_APPROVER=test-agent DF_COGNITO_ENDPOINT=http://127.0.0.1:4712/
export FAKE_COGNITO_PORT=4712 FAKE_COGNITO_CLIENT=estateclient0000 FAKE_COGNITO_USERS='{"requester@example.test":"Estate-test-1234","approver@example.test":"Estate-test-1234"}'
export VITE_DF_ESTATE_URL=http://127.0.0.1:4716
LOCK="${DF_LAB_LOCK_DIR:-$HOME/.AGENTS-temp/defense-factory/locks}/main.lock"
[ ! -e "$LOCK" ] || { echo 'STOP: main lab is in use; nothing touched.' >&2; exit 1; }
for p in 4710 4711 4712 4716; do if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "STOP: local test port $p is in use." >&2; exit 1; fi; done
node "$ROOT/server/live-proof.ts" preflight > "$OUT/preflight.log" 2>&1
node "$ROOT/server/live-proof.ts" fixtures
PIDS=""
PLANTED=0
cleanup(){
  g39_status=$?; trap - EXIT
  for p in $PIDS; do kill "$p" 2>/dev/null || true; done
  for p in $PIDS; do wait "$p" 2>/dev/null || true; done
  if [ -f "$LOCK" ] && grep -q '^g39-estate .* buckets$' "$LOCK"; then
    "$ROOT/lab/lab.sh" buckets clear > "$OUT/cleanup.log" 2>&1 || g39_status=1
  elif [ "$PLANTED" = 1 ]; then
    g39_status=1
  fi
  node "$ROOT/server/live-proof.ts" zero > "$OUT/zero.log" 2>&1 || g39_status=1
  if [ "$g39_status" = 0 ]; then echo "$(TZ=Asia/Singapore date '+%H:%M') SGT PASS: live test and teardown to 0. Evidence: $OUT"; else echo "$(TZ=Asia/Singapore date '+%H:%M') SGT FAIL: inspect private evidence at $OUT" >&2; fi
  exit "$g39_status"
}
trap cleanup EXIT
"$ROOT/lab/lab.sh" buckets plant > "$OUT/plant.log" 2>&1
PLANTED=1
node "$ROOT/server/live-proof.ts" planted > "$OUT/planted.log" 2>&1
node "$ROOT/lab/tools/fake-cognito.ts" > "$OUT/fake-cognito.log" 2>&1 & PIDS="$PIDS $!"
node "$ROOT/bridge/server.ts" > "$OUT/bridge.log" 2>&1 & PIDS="$PIDS $!"
node "$ROOT/server/index.ts" > "$OUT/estate.log" 2>&1 & PIDS="$PIDS $!"
(cd "$ROOT/app" && exec node node_modules/vite/bin/vite.js) > "$OUT/page.log" 2>&1 & PIDS="$PIDS $!"
for _ in $(seq 1 30); do if curl -fs -o /dev/null http://localhost:4710/ && curl -fs -o /dev/null http://127.0.0.1:4716/estate/health && curl -fs -o /dev/null -H 'Host: localhost:4711' http://127.0.0.1:4711/api/people; then break; fi; sleep 1; done
(cd "$ROOT/app" && DF_E2E_LIVE_ESTATE=1 DF_E2E_URL=http://localhost:4710 DF_E2E_OUT="$OUT/playwright" npx playwright test e2e/estate-live.spec.ts) > "$OUT/browser.log" 2>&1
node "$ROOT/server/live-proof.ts" readback > "$OUT/readback.log" 2>&1
