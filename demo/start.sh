#!/bin/bash
# The Defense Factory demo for the Ops department. One command. Sample data only: nothing real runs, no AWS, no login, nothing leaves this Mac.
#
#   demo/start.sh          starts the page on http://127.0.0.1:4410 (installs the page's packages the first time) and opens it, fresh
#   DF_DEMO_PORT=4411 demo/start.sh   another port
#   Ctrl-C                 stops it
#
# Needs Node 22+ (the same as ./ci.sh). To begin again in the middle of a demo: demo/reset.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${DF_DEMO_PORT:-4410}"
cd "$ROOT/app"
[ -d node_modules ] || { echo "First run: installing the page's packages (about a minute)."; npm ci --silent; }
URL="http://127.0.0.1:$PORT/?reset"
echo "Demo page: http://127.0.0.1:$PORT  (sample data; Ctrl-C stops it)"
( for _ in $(seq 1 40); do curl -fs "http://127.0.0.1:$PORT/" > /dev/null 2>&1 && { open "$URL" 2> /dev/null || xdg-open "$URL" 2> /dev/null || true; break; }; sleep 1; done ) &
# VITE_DF_MODE is not set: the page starts on sample data, also when a bridge happens to run.
exec npx vite --host 127.0.0.1 --port "$PORT" --strictPort
