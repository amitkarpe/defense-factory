#!/bin/bash
# Back to the first screen of the demo: opens the page with ?reset, which forgets the sample log, the name and the mode this browser kept.
# The state of the cards lives in the page, so a reload also starts them over. Run it between two demos. Server: demo/start.sh.
set -euo pipefail
PORT="${DF_DEMO_PORT:-4410}"
curl -fs "http://127.0.0.1:$PORT/" > /dev/null 2>&1 || { echo "The demo is not running on port $PORT. Start it: demo/start.sh" >&2; exit 1; }
open "http://127.0.0.1:$PORT/?reset" 2> /dev/null || xdg-open "http://127.0.0.1:$PORT/?reset" 2> /dev/null || echo "Open http://127.0.0.1:$PORT/?reset in the browser."
echo "Reset. The page starts on the Security tab with an empty log."
