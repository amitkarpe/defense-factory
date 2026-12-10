#!/usr/bin/env bash
# Try Defense Factory on sample data, on this computer only. One command: it installs what is missing, then opens
# the page. Nothing talks to AWS. Stop it with Ctrl-C.
#   ./try.sh            start it
#   ./try.sh --check    start it, see that the page and its server answer, stop it again (CI uses this)
set -euo pipefail
cd "$(dirname "$0")"

stop() { echo "STOP: $*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || stop "Node 24 or newer is needed (https://nodejs.org)."
major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$major" -ge 24 ] || stop "Node 24 or newer is needed. This computer has $(node -v)."

PAGE="${DF_CONSOLE_PORT:-4400}"
SERVER="${DF_CONSOLE_SERVER_PORT:-$((PAGE + 8))}"
free() { node -e 'const s=require("node:net").createServer();s.once("error",()=>process.exit(1));s.listen(+process.argv[1],"127.0.0.1",()=>s.close())' "$1"; }
for port in "$PAGE" "$SERVER"; do
  free "$port" || stop "port $port is in use on this computer. Pick another page port, for example: DF_CONSOLE_PORT=4500 ./try.sh"
done

for part in app console console/web; do
  # Installs only when the packages are missing or older than the lock file.
  if [ ! "$part/node_modules/.package-lock.json" -nt "$part/package-lock.json" ]; then
    echo "Installing the packages of $part (once) ..."
    (cd "$part" && npm ci --no-fund --no-audit --loglevel=error >/dev/null) || stop "the packages of $part did not install. Run 'npm ci' in $part to see why."
  fi
done

export DF_CONSOLE_PORT="$PAGE" DF_CONSOLE_SERVER_PORT="$SERVER"
URL="http://127.0.0.1:$PAGE/start"
echo
echo "Sample data only. Open  $URL"
echo

if [ "${1:-}" != "--check" ]; then
  cd console && exec npm run dev
fi

# --check: its own process group, so that the page and the server both stop.
set -m
log="$(mktemp)"
(cd console && exec npm run dev) >"$log" 2>&1 &
group=$!
trap 'kill -- "-$group" 2>/dev/null || true; wait "$group" 2>/dev/null || true; rm -f "$log"' EXIT
answers() { node -e 'fetch(process.argv[1]).then(()=>process.exit(0),()=>process.exit(1))' "$1" 2>/dev/null; }
i=0
until answers "http://127.0.0.1:$PAGE/" && answers "http://127.0.0.1:$SERVER/v1/meta"; do
  kill -0 "$group" 2>/dev/null || { cat "$log" >&2; stop "it stopped before the page answered."; }
  i=$((i + 1))
  [ "$i" -lt 60 ] || { cat "$log" >&2; stop "the page did not answer in 60 seconds."; }
  sleep 1
done
# The server must still be running a moment later: a missing package shows here.
sleep 2
answers "http://127.0.0.1:$SERVER/v1/meta" || { cat "$log" >&2; stop "the server of the page stopped."; }
echo "ok: the page and its server answer."
