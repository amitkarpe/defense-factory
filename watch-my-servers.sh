#!/usr/bin/env bash
# "Which of MY servers have this flaw?" One page on this computer about the servers of your own AWS account, read-only.
#   ./watch-my-servers.sh           start the page
#   ./watch-my-servers.sh --check   check the setup, read once, say what was read, and stop
# Needs Node 24, the AWS command line, one read-only role (lab/watch-role.yaml) and Systems Manager Inventory on the servers.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

stop() { echo "STOP: $*" >&2; exit 1; }
command -v node >/dev/null 2>&1 || stop "Node 24 or newer is needed (https://nodejs.org)."
major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$major" -ge 24 ] || stop "Node 24 or newer is needed. This computer has $(node -v)."
command -v "${DF_AWS_COMMAND:-aws}" >/dev/null 2>&1 || stop "The AWS command line is needed (https://aws.amazon.com/cli/)."

# The public Amazon Linux advisory file, fetched only when it is older than a day. A download only: nothing of yours is sent.
"$here/lab/tools/alas-refresh.sh" >/dev/null || echo "The advisory file could not be refreshed; the cached one is used if it is new enough." >&2
exec node "$here/bridge/mine.ts" "$@"
