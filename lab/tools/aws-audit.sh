#!/bin/sh
# Goal B2 (#449): the bridge's own record of its AWS command-line calls.
# lab/e2e.sh names this file in DF_AWS_COMMAND. One line per call, the service and the call name only
# (no arguments, so no identifier and no account number), then the real call, unchanged.
[ -n "${DF_AWS_AUDIT:-}" ] && printf '%s %s\n' "${1:-}" "${2:-}" >> "$DF_AWS_AUDIT"
exec aws "$@"
