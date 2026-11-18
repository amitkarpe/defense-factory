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

call ssm send-command --document-name defense-factory-lab-worker1-check-packages --instance-ids i-0123456789abcdef0 --region ap-southeast-1
[ "$(cat "$T/audit")" = "ssm send-command defense-factory-lab-worker1-check-packages" ] || fail "the audit line is: $(cat "$T/audit")"
call ssm send-command --document-name=defense-factory-lab-worker1-update-packages --instance-ids i-0123456789abcdef0
[ "$(cat "$T/audit")" = "ssm send-command defense-factory-lab-worker1-update-packages" ] || fail "the audit line (--document-name=) is: $(cat "$T/audit")"
grep -q 'i-0123' "$T/audit" && fail "a server id reached the audit"
ok "the audit records the document name of a send-command, and nothing else of it"

: > "$T/audit"
for d in check-packages scan-oss health scan-now; do call ssm send-command --document-name "defense-factory-lab-worker1-$d"; cat "$T/audit" >> "$T/all"; done
cp "$T/all" "$T/audit"
[ "$(count)" = 0 ] || fail "the four read documents counted: $(count) / $(cat "$T/audit")"
ok "a send to check-packages, scan-oss, health or scan-now is not a change"

for d in update-packages undo-update; do
  call ssm send-command --document-name "defense-factory-lab-worker1-$d"
  [ "$(count)" = 1 ] || fail "$d was not counted: $(count)"
done
call ssm send-command --instance-ids i-0123456789abcdef0
[ "$(count)" = 1 ] || fail "a send with no document name was not counted: $(count)"
# Plants: a name that only ends in, starts like or contains a read name is not a read (the architect's cases on #463).
for bad in check-packages evil-health foo-update-packages-scan-now defense-factory-lab-x-update-packages-health \
  defense-factory-lab-worker1-check-packages-and-more defense-factory-lab-worker1-update-packages-health \
  defense-factory-lab-averylonglabname1-health defense-factory-lab-Worker1-health defense-factory-lab--health \
  other-defense-factory-lab-worker1-health defense-factory-lab-worker1-HEALTH; do
  call ssm send-command --document-name "$bad"
  [ "$(count)" = 1 ] || fail "the document $bad was not counted as a change: $(count) / $(cat "$T/audit")"
done
call ssm send-command --document-name "$(printf 'x\ndefense-factory-lab-worker1-health')"
[ "$(count)" = 1 ] || fail "a document name with a line break was not counted as one change: $(count)"
# A real lab name of the longest and shortest form is a read, and so is another lab's.
for lab in ab abcdefghijkl worker2; do
  call ssm send-command --document-name "defense-factory-lab-$lab-scan-oss"
  [ "$(count)" = 0 ] || fail "the read document of lab $lab was counted: $(count)"
done
ok "update-packages, undo-update, no document and eleven look-alikes (open prefix, open lab segment, wrong case, line break) all count; a lab name of 2 to 12 characters is still a read"

call ssm send-command --document-name defense-factory-lab-worker1-update-packages
"$HERE/ai-path-snapshot.sh" "$T/none.jsonl" "$T/audit" list | grep -qx "ssm send-command defense-factory-lab-worker1-update-packages" || fail "list does not name the write"
call ssm get-command-invocation
[ "$(count)" = 0 ] || fail "get-command-invocation counted"
ok "list names the write; a get-command-invocation poll is still a read"
