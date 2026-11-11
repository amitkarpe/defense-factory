#!/bin/bash
# Defense Factory: refresh the cached Amazon Linux 2023 security advisories (ALAS), the second source of a fixed version (Goal 20 phase B, Issue #99).
# Read-only. One public HTTPS download (cdn.amazonlinux.com), no AWS account, no credentials, nothing written but the cache file.
#
#   lab/tools/alas-refresh.sh            Downloads only when the cache is older than 24 hours.
#   lab/tools/alas-refresh.sh --force    Downloads now.
#   lab/tools/alas-refresh.sh --status   Shows the cache file and its age. Downloads nothing.
#
# The cache is outside Git: $DF_ALAS_FILE, or ~/.AGENTS-temp/defense-factory/alas/updateinfo.xml.gz.
set -euo pipefail

FILE="${DF_ALAS_FILE:-$HOME/.AGENTS-temp/defense-factory/alas/updateinfo.xml.gz}"
MIRROR_LIST="https://cdn.amazonlinux.com/al2023/core/mirrors/latest/x86_64/mirror.list"
MAX_AGE=$((24 * 3600))

age() { echo $(( $(date +%s) - $(stat -f %m "$FILE" 2>/dev/null || stat -c %Y "$FILE") )); }

if [ "${1:-}" = "--status" ]; then
  if [ -f "$FILE" ]; then echo "ALAS cache: $FILE, $(( $(age) / 3600 )) hours old, $(wc -c < "$FILE" | tr -d ' ') bytes"; else echo "ALAS cache: none ($FILE)"; fi
  exit 0
fi
if [ "${1:-}" != "--force" ] && [ -f "$FILE" ] && [ "$(age)" -lt "$MAX_AGE" ]; then
  echo "ALAS cache is fresh ($(( $(age) / 3600 )) hours old). Nothing downloaded."
  exit 0
fi

mkdir -p "$(dirname "$FILE")"
TMP="$(mktemp "$FILE.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
BASE="$(curl -fsS -m 30 "$MIRROR_LIST" | head -1)"
case "$BASE" in https://cdn.amazonlinux.com/*) ;; *) echo "The mirror list did not name an Amazon Linux address. Cache not changed." >&2; exit 1 ;; esac
curl -fsS -m 300 -o "$TMP" "${BASE%/}/repodata/updateinfo.xml.gz"
# Keep the old cache unless the new file is a real feed.
gunzip -t "$TMP"
START="$(gunzip -c "$TMP" | head -c 4096 || true)"
case "$START" in *"<updates"*) ;; *) echo "The download is not an updateinfo feed. Cache not changed." >&2; exit 1 ;; esac
mv "$TMP" "$FILE"
trap - EXIT
echo "ALAS cache refreshed: $FILE, $(wc -c < "$FILE" | tr -d ' ') bytes."
