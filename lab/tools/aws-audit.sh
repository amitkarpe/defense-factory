#!/bin/sh
# Goal B2 (#449): the bridge's own record of its AWS command-line calls.
# lab/e2e.sh names this file in DF_AWS_COMMAND. One line per call, the service and the call name only
# (no other argument, so no identifier and no account number), then the real call, unchanged.
# One exception (#418): "ssm send-command" also records its document name, because only the document says whether the
# command changes a server. Only the full name of one of the bridge's six fixed documents is recorded
# (defense-factory-lab-<lab name>-<kind>: no server id, no account); any other name is left out, so that send counts as a change.
if [ -n "${DF_AWS_AUDIT:-}" ]; then
  doc=""
  if [ "${1:-}" = "ssm" ] && [ "${2:-}" = "send-command" ]; then
    prev=""
    for arg in "$@"; do
      [ "$prev" = "--document-name" ] && doc="$arg"
      case "$arg" in --document-name=*) doc="${arg#--document-name=}" ;; esac
      prev="$arg"
    done
    case "$doc" in *"
"*) doc="" ;; esac   # a name with a line break is never a document name
    printf '%s\n' "$doc" | grep -Eq '^defense-factory-lab-[a-z][a-z0-9]{1,11}-(check-packages|scan-oss|health|scan-now|listeners|libraries|shield-read|shield-service|update-packages|undo-update)$' || doc=""
  fi
  printf '%s %s%s\n' "${1:-}" "${2:-}" "${doc:+ $doc}" >> "$DF_AWS_AUDIT"
fi
exec aws "$@"
