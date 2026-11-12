#!/bin/bash
# Option C only: builds, contract checks and the unmodified shared A/B/C browser score.
# Every write is to a disposable MOCK SQLite file. No AWS or old-app CI is invoked.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")" && pwd)"
OUT="${DF_PROTO_OUT:-$HOME/.AGENTS-temp/defense-factory/g40-c/check-$(TZ=Asia/Singapore date +%Y%m%d-%H%M%S-SGT)}"
PORT="${DF_PROTO_PORT:-4484}"; API=$((PORT+1))
for p in "$PORT" "$API"; do
  if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "STOP: port $p is in use" >&2; exit 1; fi
done
mkdir -p "$OUT"; chmod 700 "$OUT"
[ ! -e "$OUT/mock.sqlite" ] || { echo 'STOP: use a fresh test output directory' >&2; exit 1; }
PAGE=''; SERVER=''
cleanup(){
  [ -z "$PAGE" ] || kill "$PAGE" 2>/dev/null || true
  [ -z "$SERVER" ] || kill "$SERVER" 2>/dev/null || true
  [ -z "$PAGE" ] || wait "$PAGE" 2>/dev/null || true
  [ -z "$SERVER" ] || wait "$SERVER" 2>/dev/null || true
}
trap cleanup EXIT
[ -d "$ROOT/server/node_modules" ] || npm --prefix "$ROOT/server" ci --ignore-scripts > "$OUT/npm-server.log" 2>&1
[ -d "$ROOT/app/node_modules" ] || npm --prefix "$ROOT/app" ci --ignore-scripts > "$OUT/npm-app.log" 2>&1
npm --prefix "$ROOT/server" run check > "$OUT/server-check.log" 2>&1
npm --prefix "$ROOT/server" test > "$OUT/server-test.log" 2>&1
npm --prefix "$ROOT/app" run build > "$OUT/build.log" 2>&1
(cd "$ROOT/server" && DF_ESTATE_PORT="$API" DF_ESTATE_ORIGIN="http://127.0.0.1:$PORT" DF_ESTATE_DB="$OUT/mock.sqlite" exec node index.ts) > "$OUT/server.log" 2>&1 & SERVER=$!
(cd "$ROOT/app" && VITE_DF_ESTATE_URL="http://127.0.0.1:$API" exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$PORT" --strictPort) > "$OUT/page.log" 2>&1 & PAGE=$!
for _ in $(seq 1 30); do
  if curl -fs -o /dev/null "http://127.0.0.1:$PORT/" && curl -fs -H 'x-df-person: Asha Rao' -o /dev/null "http://127.0.0.1:$API/api/meta"; then break; fi
  sleep 1
done
cp "$ROOT/docs/foundation/proto-kit/measure.mjs" "$OUT/measure.mjs"
ln -s "$ROOT/app/node_modules" "$OUT/node_modules"
node "$OUT/measure.mjs" "http://127.0.0.1:$PORT" "$OUT/measure" --write > "$OUT/measure.log" 2>&1
node "$ROOT/app/check-c.mjs" "http://127.0.0.1:$PORT" "$OUT/extra" > "$OUT/extra.log" 2>&1
node --input-type=module - "$OUT/measure/result.json" <<'JS'
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
const checks=Object.values(r.checks),passed=checks.filter(x=>!String(x).startsWith('FAIL')).length;
console.log(`Shared checks: ${passed}/${checks.length}; overview scrolls: ${r.numbers.overviewScrolls}; console errors: ${r.errors.length}`);
if(checks.length!==14||passed!==14||r.numbers.overviewScrolls||r.errors.length)process.exit(1);
JS
echo "$(TZ=Asia/Singapore date '+%H:%M') SGT PASS: prototype build, contract tests and shared browser score. Evidence: $OUT"
