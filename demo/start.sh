#!/bin/bash
# The Defense Factory demo for the Ops department. One command. Sample data only (the console in MOCK): nothing real
# runs, no AWS, no login, nothing leaves this Mac.
#
#   demo/start.sh                         starts the console on this lab's page port (worker1: http://127.0.0.1:4400),
#                                         fresh, and opens it (installs the console's packages the first time)
#                                         (also http://df.localhost/ when local-hub is up)
#   DF_LAB_NAME=validator demo/start.sh   the ports of another lab in lab/labs.json (validator: 4410)
#   Ctrl-C                                stops it. Start it again to begin fresh
#
# Needs Node 22+ (the same as ./ci.sh).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/console"
for d in . web; do
  [ -d "$d/node_modules" ] || { echo "First run: installing the console's packages (about a minute)."; (cd "$d" && npm ci --silent); }
done
export DF_CONSOLE_MODE=MOCK
# The default lab (worker1) is also http://df.localhost/ behind the shared front door (local-hub, port 80). Another lab keeps its own port.
case "${DF_LAB_NAME:-worker1}" in worker1) export DF_CONSOLE_NAME="${DF_CONSOLE_NAME:-df.localhost}" ;; esac
PORT="$(node -e 'import("./server/config.ts").then((m) => console.log(m.readConfig().pagePort))')"
# A new sample database for each demo, removed at the end: every start is fresh.
DATA="$(mktemp -d "${TMPDIR:-/tmp}/df-demo.XXXXXX")"
trap 'command rm -rf "$DATA"' EXIT
export DF_CONSOLE_DIR="$DATA"
URL="http://127.0.0.1:$PORT/"
echo "Demo: $URL  (sample data; Ctrl-C stops it)"
( for _ in $(seq 1 60); do curl -fs "$URL" > /dev/null 2>&1 && { open "$URL" 2> /dev/null || xdg-open "$URL" 2> /dev/null || true; break; }; sleep 1; done ) &
npm run dev
