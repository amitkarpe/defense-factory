#!/bin/bash
# Goal B2 (#418): the AI-path counter treats an "ssm send-command" by its document. Part of ./ci.sh; no AWS call (a fake aws).
# Safety rule guarded: "the AI path writes nothing" must keep counting a send to an update or undo document, and a send
# with no document name (fail closed), while the four read documents (the intake's own checks) are not counted.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"; trap '/bin/rm -rf "$T"' EXIT
mkdir "$T/bin"; printf '#!/bin/sh\nexit 0\n' > "$T/bin/aws"; chmod +x "$T/bin/aws"
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
call() { : > "$T/audit"; PATH="$T/bin:$PATH" DF_AWS_AUDIT="$T/audit" "$HERE/aws-audit.sh" "$@"; }
count() { "$HERE/ai-path-snapshot.sh" "$T/none.jsonl" "$T/audit" | cut -d' ' -f2; }

call ssm send-command --document-name lab-check-packages --instance-ids i-0123456789abcdef0 --region ap-southeast-1
[ "$(cat "$T/audit")" = "ssm send-command lab-check-packages" ] || fail "the audit line is: $(cat "$T/audit")"
call ssm send-command --document-name=lab-update-packages --instance-ids i-0123456789abcdef0
[ "$(cat "$T/audit")" = "ssm send-command lab-update-packages" ] || fail "the audit line (--document-name=) is: $(cat "$T/audit")"
grep -q 'i-0123' "$T/audit" && fail "a server id reached the audit"
ok "the audit records the document name of a send-command, and nothing else of it"

: > "$T/audit"
for d in check-packages scan-oss health scan-now; do call ssm send-command --document-name "lab-$d"; cat "$T/audit" >> "$T/all"; done
cp "$T/all" "$T/audit"
[ "$(count)" = 0 ] || fail "the four read documents counted: $(count) / $(cat "$T/audit")"
ok "a send to check-packages, scan-oss, health or scan-now is not a change"

for d in update-packages undo-update; do
  call ssm send-command --document-name "lab-$d"
  [ "$(count)" = 1 ] || fail "$d was not counted: $(count)"
done
call ssm send-command --instance-ids i-0123456789abcdef0
[ "$(count)" = 1 ] || fail "a send with no document name was not counted: $(count)"
call ssm send-command --document-name "check-packages"
[ "$(count)" = 1 ] || fail "a document that only equals a read name, with no lab prefix, was not counted: $(count)"
call ssm send-command --document-name "lab-check-packages-and-more"
[ "$(count)" = 1 ] || fail "a document that only starts like a read one was not counted: $(count)"
ok "update-packages, undo-update, no document, a bare read name and a look-alike all count (fail closed)"

call ssm send-command --document-name lab-update-packages
"$HERE/ai-path-snapshot.sh" "$T/none.jsonl" "$T/audit" list | grep -qx "ssm send-command lab-update-packages" || fail "list does not name the write"
call ssm get-command-invocation
[ "$(count)" = 0 ] || fail "get-command-invocation counted"
ok "list names the write; a get-command-invocation poll is still a read"
