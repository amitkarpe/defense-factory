#!/bin/bash
# Throw-away option C only. Never merge this branch into the real application.
set -euo pipefail
export DF_PROTO_PORT="${DF_CI_PORT:-4484}"
exec bash "$(cd "$(dirname "$0")" && pwd)/prototype-check.sh"
