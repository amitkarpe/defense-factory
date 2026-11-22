#!/bin/bash
# Defense Factory: Goal H, milestone 2 (#551). Read every scanner row, page by page, with read-only commands.
#
#   lab/scan-all.sh <stack> <instance-id> <out-file>    Runs the `scan-oss` document page after page (Offset 0, 200, 400 ...) and saves ONE merged answer.
#
# One page = one run of the document with no CVE asked and an Offset. The next offset is the offset plus the rows the page printed; paging goes on
# while a page says `oss-capped` and fewer than 2000 rows are read (the ceiling). The merge (lab/tools/scan-merge.ts) stops on a cut or failed page,
# pages of two scans, or overlapping rows. When the ceiling is hit the merged answer says how many rows it leaves out (`oss-capped`).
# The commands only READ (a scan, no change). Pages are kept next to the out-file as <out-file>.page-N.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
die() { echo "STOP: $*" >&2; exit 2; }
[ $# -eq 3 ] || die "use: lab/scan-all.sh <stack> <instance-id> <out-file>."
STACK="$1"; ID="$2"; OUT="$3"
case "$ID" in i-*) ;; *) die "$ID is not an instance id." ;; esac
case "$STACK" in *[!A-Za-z0-9-]*|"") die "$STACK is not a stack name." ;; esac
CEILING=2000

offset=0; n=0; pages=()
while :; do
  n=$((n + 1)); f="$OUT.page-$n"
  cid="$(aws ssm send-command --document-name "$STACK-scan-oss" --instance-ids "$ID" --parameters "Cves=[\"\"],Offset=[\"$offset\"]" \
    --comment "defense-factory scan-all page $n" --query 'Command.CommandId' --output text)" || die "page $n: the command was not sent."
  st=""
  for _ in $(seq 1 90); do
    sleep 10
    st="$(aws ssm get-command-invocation --command-id "$cid" --instance-id "$ID" --query Status --output text 2>/dev/null)" || continue
    case "$st" in Success) break ;; Failed|Cancelled|TimedOut) die "page $n: the command ended $st." ;; esac
  done
  [ "$st" = "Success" ] || die "page $n: the command did not finish."
  aws ssm get-command-invocation --command-id "$cid" --instance-id "$ID" --query StandardOutputContent --output text > "$f" || die "page $n: the answer was not read."
  grep -q '^oss-end ' "$f" || die "page $n: the answer was cut short (see $f)."
  rows="$(grep -c '^oss-finding ' "$f")"
  echo "page $n: offset $offset, $rows rows, $(grep '^oss-capped' "$f" || echo 'not capped')"
  pages+=("$f"); offset=$((offset + rows))
  grep -q '^oss-capped ' "$f" || break
  [ "$rows" -gt 0 ] || die "page $n has no rows but says more are left: stopping."
  [ "$offset" -lt "$CEILING" ] || break
done
node "$HERE/tools/scan-merge.ts" "${pages[@]}" > "$OUT" || die "the pages did not merge (see above)."
echo "merged: $(grep -c '^oss-finding ' "$OUT") rows in $OUT; $(grep '^oss-capped' "$OUT" || echo 'nothing left out')"
