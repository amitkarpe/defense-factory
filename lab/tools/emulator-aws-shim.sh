#!/bin/bash
# An "aws" for the emulator tests (Goal 21, Issue #127; Floci since Goal 22, Issue #138). Name it in DF_AWS_COMMAND (Issue #165; before that it sat first on PATH), and the bridge's own code runs against the local emulator
# without one edit in bridge/: the bridge starts `aws ... --profile X --region Y`; this drops the profile and the region (Floci has its own, us-east-1, and keeps each region apart), keeps the rest, and starts the REAL aws
# in a clean environment that holds only the emulator's endpoint and keys (from `emulator.sh env`). Real credentials cannot reach it.
# It refuses to run when no emulator is up, so a missing setting can never mean "go to real AWS".
set -euo pipefail
# A shell start file (BASH_ENV, ENV) can put real AWS settings back into every bash: nothing started from here inherits it (and the real aws runs under `env -i` below).
unset BASH_ENV ENV

TOOLS="$(cd "$(dirname "$0")" && pwd)"
REAL="${DF_REAL_AWS:-}"
[ -n "$REAL" ] && [ -x "$REAL" ] || { echo "emulator-aws-shim: DF_REAL_AWS (the path of the real aws program) is not set." >&2; exit 90; }

lines="$("$TOOLS/emulator.sh" env 2>/dev/null)" || { echo "emulator-aws-shim: no emulator is up. Nothing was run." >&2; exit 91; }
case "$lines" in *"AWS_ENDPOINT_URL=http://127.0.0.1:"*) ;; *) echo "emulator-aws-shim: the endpoint is not the local emulator. Nothing was run." >&2; exit 92 ;; esac

args=()
skip=0
for a in "$@"; do
  if [ "$skip" = 1 ]; then skip=0; continue; fi
  case "$a" in
    --profile|--region) skip=1 ;;
    --profile=*|--region=*) ;;
    *) args+=("$a") ;;
  esac
done

# One value per line (a path may hold a space): the emulator's AWS_* values only, nothing else from this shell.
envargs=(HOME=/nonexistent PATH=/usr/bin:/bin AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_PAGER=)
while IFS= read -r l; do case "$l" in AWS_PAGER=*|"") ;; *) envargs+=("$l") ;; esac; done <<< "$lines"
exec env -i "${envargs[@]}" "$REAL" "${args[@]}"
