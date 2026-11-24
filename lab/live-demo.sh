#!/bin/bash
# Defense Factory: the LIVE console for a demo with REAL sign-ins (Goal N, #577). Like lab/hand-trial.sh, but nothing is faked:
# real Amazon Cognito (e-mail + password), real human approvals (nobody approves for you), the people list from ~/.config.
#
#   lab/live-demo.sh      Starts the bridge, the console server and the page for one lab (default `amit`). Ctrl+C stops only what it started.
#
# Needs: the lab servers (lab/lab.sh up, with the same lab environment), a Cognito client file (default ~/.config/defense-factory/cognito.lab.json:
# the client id of the user pool, no secret; Cognito's sign-in call needs no AWS credentials, so the pool may be in another account than the servers),
# and a people list (default ~/.config/defense-factory/people.json: name, role ops|manager, e-mail). Both stay outside Git.
# The page is http://live.df.localhost/ (a name, never a port: the local Caddy front door, ~/git/local-hub, sends it to the page port; df.localhost is
# the sample-data MOCK page). It uses the lab's ports (lab/labs.json), the same as the always-on MOCK service of df.localhost (port 4400,
# lab worker1) only when DF_LAB_NAME=worker1; `amit` has its own ports (4470). DF_CONSOLE_NAME overrides the name.
# The profile comes from DF_LAB_PROFILE (default amit). It never makes, changes or deletes a lab server.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
export DF_LAB_NAME="${DF_LAB_NAME:-amit}"
# The bridge reads DF_LAB_PROFILE and DF_LAB_ACCOUNT_FILE (bridge/identity.ts); the defaults here are Amit's own `amit` account, so the script
# works without sourcing an environment file first. Another account: set both before the script.
export DF_LAB_PROFILE="${DF_LAB_PROFILE:-amit}" DF_LAB_ACCOUNT_FILE="${DF_LAB_ACCOUNT_FILE:-$HOME/.config/defense-factory/lab-account-amit}"
export AWS_PROFILE="$DF_LAB_PROFILE" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
eval "$(node "$HERE/tools/lab-name.ts" shell)" || exit 1
export DF_LAB_NAME="$LAB" DF_LAB_STACK="$STACK" DF_PAGE_PORT="$PAGE_PORT" DF_BRIDGE_PORT="$BRIDGE_PORT"
CONSOLE_PORT="$((PAGE_PORT + 8))"
export DF_CONSOLE_PORT="$PAGE_PORT" DF_CONSOLE_SERVER_PORT="$CONSOLE_PORT"
CONSOLE_NAME="${DF_CONSOLE_NAME:-live.df.localhost}"
API="127.0.0.1:$BRIDGE_PORT"
COGNITO_FILE="${DF_COGNITO_FILE:-$HOME/.config/defense-factory/cognito.lab.json}"
PEOPLE_FILE="${DF_PEOPLE_FILE:-$HOME/.config/defense-factory/people.json}"

die() { echo "STOP: $*" >&2; exit 1; }
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }

[ -r "$COGNITO_FILE" ] || die "no Cognito client file ($COGNITO_FILE)."
[ -r "$PEOPLE_FILE" ] || die "no people list ($PEOPLE_FILE): {\"people\":[{\"name\":\"...\",\"role\":\"ops\",\"email\":\"...\"},...]}."
for port in "$PAGE_PORT" "$BRIDGE_PORT" "$CONSOLE_PORT"; do
  if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$port/"; then die "port $port is already in use (lab $LAB). Stop what runs there (a MOCK service on the same port, an earlier run), then start again."; fi
done

OUT="$HOME/.AGENTS-temp/defense-factory/lab/$LAB/live-demo-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$(dirname "$OUT")"; mkdir "$OUT"; chmod 700 "$OUT"; mkdir "$OUT/inbox"
STARTED=()
cleanup() { for pid in "${STARTED[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT
trap 'exit 130' INT TERM

export DF_PASSKEY_FILE="$OUT/passkeys.json"
# The AI button (Goal N): a direct provider with no tools, never AgentCore. The key is read by its NAME from ~/.env and given to the bridge
# process only (never printed, never logged, not in the console server's or the page's environment). With no key the button answers "no key"
# and the page keeps the reading from the row's own fields. The daily cap is 20 calls (the approved limit for the proof); raise it with
# DF_AI_DAILY_CALLS for the demo itself.
export DF_AI_PROVIDER="${DF_AI_PROVIDER:-anthropic}" DF_AI_MODEL="${DF_AI_MODEL:-claude-sonnet-5-5}" DF_AI_DAILY_CALLS="${DF_AI_DAILY_CALLS:-20}"
AI_KEY=""
if [ -n "${ANTHROPIC_API_KEY:-}" ]; then AI_KEY="$ANTHROPIC_API_KEY"
elif [ -r "$HOME/.env" ]; then
  AI_KEY="$(sed -n -E 's/^(export )?ANTHROPIC_API_KEY=//p' "$HOME/.env" | head -1 | sed -E "s/^[\"']//; s/[\"']\$//")"
fi
unset ANTHROPIC_API_KEY
[ -n "$AI_KEY" ] && AI_NOTE="AI button: Anthropic ($DF_AI_MODEL, at most $DF_AI_DAILY_CALLS calls a day), key found by name." || AI_NOTE="AI button: no ANTHROPIC_API_KEY found, so it says so and nothing is sent."
# No DF_APPROVER: an approval is a signed-in person's own click.
(cd "$ROOT/app" && ANTHROPIC_API_KEY="$AI_KEY" DF_LEDGER_FILE="$OUT/ledger.jsonl" DF_REGISTER_FILE="$ROOT/lab/scenarios/product-register.json" \
  DF_PEOPLE_FILE="$PEOPLE_FILE" DF_COGNITO_FILE="$COGNITO_FILE" DF_INBOX_DIR="$OUT/inbox" exec node --env-file-if-exists=../.env ../bridge/server.ts >> "$OUT/bridge.log" 2>&1) & BRIDGE_PID=$!; STARTED+=($BRIDGE_PID)
(cd "$ROOT/console" && DF_CONSOLE_MODE=LIVE DF_CONSOLE_NAME="$CONSOLE_NAME" DF_CONSOLE_DIR="$OUT/console" DF_LEDGER_FILE="$OUT/ledger.jsonl" \
  DF_PEOPLE_FILE="$PEOPLE_FILE" exec node server/index.ts >> "$OUT/console.log" 2>&1) & CONSOLE_PID=$!; STARTED+=($CONSOLE_PID)
(cd "$ROOT/console/web" && DF_CONSOLE_NAME="$CONSOLE_NAME" exec npx vite >> "$OUT/page.log" 2>&1) & STARTED+=($!)

up=""
for _ in $(seq 1 60); do
  kill -0 "$BRIDGE_PID" 2>/dev/null && kill -0 "$CONSOLE_PID" 2>/dev/null \
    && curl -fs --max-time 3 -o /dev/null "http://localhost:$PAGE_PORT/" && curl -fs --max-time 3 "$API/api/health" > "$OUT/health.json" 2>/dev/null \
    && curl -fs --max-time 3 -o /dev/null "http://localhost:$CONSOLE_PORT/v1/meta" && { up=1; break; }
  sleep 1
done
[ -n "$up" ] || die "the page, the bridge or the console server did not start in 60 s (a port may be held). See the logs in $OUT."
grep -q '"approval":"HUMAN"' "$OUT/health.json" || die "the bridge is not in human-approval mode (see $OUT/health.json). Stopped."

echo "$(sgt) SGT Lab $LAB: the console is up (LIVE, real sign-in, human approvals)."
echo "  Page:  http://$CONSOLE_NAME/   (sign in with a name from the demo logins; the port $PAGE_PORT is behind the front door)"
echo "  People: $PEOPLE_FILE   Logs: $OUT"
echo "  $AI_NOTE"
echo "  Ctrl+C stops this console. It does not touch the lab servers: lab/lab.sh down does that."
wait "$BRIDGE_PID"
