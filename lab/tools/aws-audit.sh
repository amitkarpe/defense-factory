#!/bin/sh
# Goal B2 (#449): the bridge's own record of its AWS command-line calls.
# lab/e2e.sh names this file in DF_AWS_COMMAND. One line per call, the service and the call name only
# (no other argument, so no identifier and no account number), then the real call, unchanged.
# One exception (#418): "ssm send-command" also records its document name (a name such as lab-check-packages: no
# server id, no account), because only the document says whether the command changes a server.
if [ -n "${DF_AWS_AUDIT:-}" ]; then
  doc=""
  if [ "${1:-}" = "ssm" ] && [ "${2:-}" = "send-command" ]; then
    prev=""
    for arg in "$@"; do
      [ "$prev" = "--document-name" ] && doc="$arg"
      case "$arg" in --document-name=*) doc="${arg#--document-name=}" ;; esac
      prev="$arg"
    done
    doc="$(printf '%s' "$doc" | tr -cd 'A-Za-z0-9._-')"
  fi
  printf '%s %s%s\n' "${1:-}" "${2:-}" "${doc:+ $doc}" >> "$DF_AWS_AUDIT"
fi
exec aws "$@"
