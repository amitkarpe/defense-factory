#!/usr/bin/env bash
# "Which of my servers have this flaw?" No cloud, no account: your package lists stay on this computer.
#   ./affected.sh CVE-2024-6387 web1.txt web2.txt      (./affected.sh --help says how to make the lists)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

command -v node >/dev/null 2>&1 || { echo "STOP: Node 24 or newer is needed (https://nodejs.org)." >&2; exit 1; }
major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$major" -ge 24 ] || { echo "STOP: Node 24 or newer is needed. This computer has $(node -v)." >&2; exit 1; }

case " $* " in
  *" --help "* | *" -h "*) ;;
  # The public Amazon Linux advisory file, fetched only when it is older than a day. A download only: nothing of yours is sent.
  *) "$here/lab/tools/alas-refresh.sh" >/dev/null || echo "The advisory file could not be refreshed; the cached one is used if it is new enough." >&2 ;;
esac
exec node "$here/lab/tools/affected.ts" "$@"
