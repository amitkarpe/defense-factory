#!/bin/bash
# Defense Factory: the lab console for a hand trial of Goal B (docs/foundation/B-try.md, Issue #473).
# It starts what lab/e2e.sh starts for a run, and nothing else: the bridge with test approvals, a fake Cognito with six
# test people, the console server in LIVE and the page. It prints the page address, the six sign-ins, and a line
# each time the lab servers change state. It never makes, changes or deletes a lab server: lab/lab.sh does that.
#
#   lab/hand-trial.sh      Runs until Ctrl+C, then stops only the processes it started.
#
# Needs: lab/lab.sh up has made the servers; npm ci in app, bridge, console and console/web.
# One lab: DF_LAB_NAME (default worker1, see lab/labs.json) picks the ports. The test people are Amit, Deepika and Derek
# (ops: they ask) and Kishore, Jeremy and Sarwanand (managers: one approves, another gives a critical fix's second approval).
# All six have one test password: DF_TRIAL_PASSWORD from the environment, else from ~/.config/defense-factory/trial.env (outside Git),
# else a random one. It is printed at the start. It works only on this fake sign-in (the fake Cognito has no password rule), never on a
# real Cognito. The people file stays in a private folder outside Git.
# A test approval says "Test approval by agent. Not a human approval."
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
export AWS_PROFILE="${DF_LAB_PROFILE:-lab}" AWS_REGION="ap-southeast-1" AWS_DEFAULT_REGION="ap-southeast-1" AWS_PAGER=""
eval "$(node "$HERE/tools/lab-name.ts" shell)" || exit 1
export DF_LAB_NAME="$LAB" DF_LAB_STACK="$STACK" DF_PAGE_PORT="$PAGE_PORT" DF_BRIDGE_PORT="$BRIDGE_PORT"
API="127.0.0.1:$BRIDGE_PORT"
COGNITO_PORT="$((PAGE_PORT + 7))"
CONSOLE_PORT="$((PAGE_PORT + 8))"
# The console server and the page read their ports from the lab's row in lab/labs.json, or from these two. Set from the page port, so a
# lab with no row, or a page port set by hand (DF_PAGE_PORT), starts on the same ports that the checks below look at (page + 7 and + 8).
export DF_CONSOLE_PORT="$PAGE_PORT" DF_CONSOLE_SERVER_PORT="$CONSOLE_PORT"

die() { echo "STOP: $*" >&2; exit 1; }
sgt() { TZ=Asia/Singapore date +%H:%M:%S; }

# A bridge or a page that already runs is not ours to stop. Say which port and stop.
for port in "$PAGE_PORT" "$BRIDGE_PORT" "$COGNITO_PORT" "$CONSOLE_PORT"; do
  if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$port/"; then die "port $port is already in use (lab $LAB). Stop what runs there (a MOCK console, an earlier run), then start again."; fi
done

OUT="$HOME/.AGENTS-temp/defense-factory/lab/$LAB/hand-trial-$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$(dirname "$OUT")"; mkdir "$OUT"; chmod 700 "$OUT"
mkdir "$OUT/inbox"
# A console that restarts for the same lab keeps its record: DF_LEDGER_SEED is the earlier ledger (lab/two-accounts.sh).
[ -n "${DF_LEDGER_SEED:-}" ] && [ -f "$DF_LEDGER_SEED" ] && cp "$DF_LEDGER_SEED" "$OUT/ledger.jsonl"

STARTED=()
cleanup() { for pid in "${STARTED[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done; }
trap cleanup EXIT
trap 'exit 130' INT TERM

# Six test people and a fake Cognito (lab/tools/test-people.ts --trial, fake-cognito.ts).
(umask 077 && node "$HERE/tools/test-people.ts" "$OUT" --trial > "$OUT/fake-cognito.env") || die "could not make the test people."
# shellcheck disable=SC1091
. "$OUT/fake-cognito.env"
(FAKE_COGNITO_PORT="$COGNITO_PORT" exec node "$HERE/tools/fake-cognito.ts" >> "$OUT/fake-cognito.log" 2>&1) & COG_PID=$!; STARTED+=($COG_PID)
export DF_COGNITO_ENDPOINT="http://127.0.0.1:$COGNITO_PORT/"
# The passkeys and the log of this trial are its own: they never touch the owner's own files.
export DF_PASSKEY_FILE="$OUT/passkeys.json"

(cd "$ROOT/app" && DF_APPROVER=test-agent DF_LEDGER_FILE="$OUT/ledger.jsonl" DF_REGISTER_FILE="$ROOT/lab/scenarios/product-register.json" \
  DF_PEOPLE_FILE="$OUT/people.json" DF_COGNITO_FILE="$OUT/cognito.json" DF_INBOX_DIR="$OUT/inbox" exec node --env-file-if-exists=../.env ../bridge/server.ts >> "$OUT/bridge.log" 2>&1) & BRIDGE_PID=$!; STARTED+=($BRIDGE_PID)
(cd "$ROOT/console" && DF_APPROVER=test-agent DF_CONSOLE_MODE=LIVE DF_CONSOLE_DIR="$OUT/console" DF_LEDGER_FILE="$OUT/ledger.jsonl" \
  DF_PEOPLE_FILE="$OUT/people.json" exec node server/index.ts >> "$OUT/console.log" 2>&1) & CONSOLE_PID=$!; STARTED+=($CONSOLE_PID)
(cd "$ROOT/console/web" && exec npx vite >> "$OUT/page.log" 2>&1) & STARTED+=($!)

# Ready only when all four answer, and the three processes this script started are still alive. A listener of another kind on the
# console server's port or the fake Cognito's port would fail the start of ours and still let the page and the bridge answer.
up=""
for _ in $(seq 1 60); do
  kill -0 "$COG_PID" 2>/dev/null && kill -0 "$BRIDGE_PID" 2>/dev/null && kill -0 "$CONSOLE_PID" 2>/dev/null \
    && curl -fs --max-time 3 -o /dev/null "http://localhost:$PAGE_PORT/" && curl -fs --max-time 3 "$API/api/health" > "$OUT/health.json" 2>/dev/null \
    && curl -fs --max-time 3 -o /dev/null "http://localhost:$CONSOLE_PORT/v1/meta" && curl -s --max-time 3 -o /dev/null "$DF_COGNITO_ENDPOINT" && { up=1; break; }
  sleep 1
done
[ -n "$up" ] || die "the page, the bridge, the console server or the fake Cognito did not start in 60 s (a port may be held by another program). See the logs in $OUT."
grep -q '"approval":"TEST"' "$OUT/health.json" || die "the bridge is not in test-approval mode. Stopped."

echo "$(sgt) SGT Lab $LAB: the console is up (LIVE, test approvals)."
echo
echo "  Page:  http://localhost:$PAGE_PORT/   (open it as localhost: a passkey is tied to that name)"
echo "  Sign in with e-mail and password (a fake sign-in on port $COGNITO_PORT, on this Mac only: test people, test password, no real account):"
python3 - "$OUT/test-people.json" <<'EOF'
import json, sys
for p in json.load(open(sys.argv[1]))["people"]:
    print(f'    {p["name"]:<10} {p["role"]:<8} {p["email"]:<26} password {p["password"]}')
EOF
echo
echo "  Amit asks. Kishore approves (a different person). Jeremy or Sarwanand gives a critical fix's second approval."
echo "  Logs and the people file: $OUT"
echo "  Ctrl+C stops this console. It does not touch the lab servers: lab/lab.sh down does that."
echo

# Say when the servers can take the planted fault: both online in Systems Manager and the scanner has looked.
# One line for each change, not one for each look. It waits at most DF_TRIAL_READY_MINUTES (default 20) for the first "ready". On the
# deadline it names the part that is not ready, exits 1 and leaves the console running (it prints how to stop it).
# After "ready" it goes on telling changes until Ctrl+C.
DEADLINE=$((SECONDS + ${DF_TRIAL_READY_MINUTES:-20} * 60))
last=""; ready=""
while true; do
  state="$(curl -fs --max-time 20 "$API/api/servers" 2>/dev/null | python3 -c '
import json, sys
try:
    s = json.load(sys.stdin)["servers"]
except Exception:
    print("other|not readable yet"); sys.exit()
if not s:
    print("other|no lab servers (run lab/lab.sh up)")
else:
    online = [x for x in s if x.get("online")]
    scanned = [x for x in online if x.get("scanned") and x.get("findings", 0) > 100]
    if len(s) != 2:
        print(f"other|waiting: the trial needs exactly 2 lab servers and this lab has {len(s)} (lab/lab.sh servers 2)")
    elif len(online) == 2 and len(scanned) == 2:
        print("ready|ready: 2 servers online and the scanner has looked. Plant the fault now: lab/lab.sh fault a \x27sudo*\x27")
    elif len(online) < 2:
        print(f"boot|waiting: {len(online)} of {len(s)} servers online, {len(scanned)} scanned")
    else:
        print(f"scan|waiting: {len(online)} of {len(s)} servers online, {len(scanned)} scanned")
' 2>/dev/null || echo "other|not readable yet")"
  kind="${state%%|*}"; state="${state#*|}"
  if [ "$state" != "$last" ]; then echo "$(sgt) SGT $state"; last="$state"; fi
  [ "$kind" = "ready" ] && ready=1
  if [ -z "$ready" ] && [ "$SECONDS" -ge "$DEADLINE" ]; then
    case "$kind" in
      boot) why="a lab server is not online in Systems Manager (it is still booting, or its agent did not start)." ;;
      scan) why="both servers are online, but the scanner has not looked at both (the scanner is the part that is not ready)." ;;
      *)    why="$state" ;;
    esac
    echo "$(sgt) SGT STOP: not ready after ${DF_TRIAL_READY_MINUTES:-20} minutes: $why" >&2
    echo "The console is left running (page $PAGE_PORT, logs in $OUT). Stop it with: kill ${STARTED[*]}" >&2
    STARTED=()   # leave the console up, so the cause can be looked at
    exit 1
  fi
  sleep 20
done
