#!/bin/bash
# Defense Factory: refresh the cached Amazon Linux 2023 security advisories (ALAS), the second source of a fixed version (Goal 20 phase B, Issue #99).
# Read-only. Public HTTPS downloads (cdn.amazonlinux.com), no AWS account, no credentials, nothing written but the cache file and its note.
#
#   lab/tools/alas-refresh.sh            Downloads only when the cache is older than 24 hours.
#   lab/tools/alas-refresh.sh --force    Downloads now.
#   lab/tools/alas-refresh.sh --status   Shows the cache file and its age. Downloads nothing.
#
# The cache is outside Git: $DF_ALAS_FILE, or ~/.AGENTS-temp/defense-factory/alas/updateinfo.xml.gz.
# Next to it is a note, <cache>.meta.json: the sha256 of the file (checked here against the repository's own list, repomd.xml), the newest `updated`
# date inside the feed, and the time of the fetch. The page (bridge/alas.ts) loads the feed only when the file still has that checksum, and it takes the
# age of the feed from the note, never from the time the file was last touched. A new cache and its note replace the old ones only when every check passed.
set -euo pipefail

FILE="${DF_ALAS_FILE:-$HOME/.AGENTS-temp/defense-factory/alas/updateinfo.xml.gz}"
MIRROR_LIST="https://cdn.amazonlinux.com/al2023/core/mirrors/latest/x86_64/mirror.list"
MAX_AGE=$((24 * 3600))

META="$FILE.meta.json"

sha256() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1; else sha256sum "$1" | cut -d' ' -f1; fi; }
# The age of the cache is the fetch time in its note, as the page sees it, never the time the file was last touched. No readable note: as old as it can be.
age() {
  local at epoch
  at="$(sed -n 's/.*"fetchedAt":"\([^"]*\)".*/\1/p' "$META" 2>/dev/null | head -1)"
  epoch="$(date -j -u -f '%Y-%m-%dT%H:%M:%SZ' "$at" +%s 2>/dev/null || date -u -d "$at" +%s 2>/dev/null || true)"
  if [ -z "$epoch" ]; then echo 999999999; else echo $(( $(date +%s) - epoch )); fi
}

if [ "${1:-}" = "--status" ]; then
  if [ -f "$FILE" ]; then echo "ALAS cache: $FILE, $(( $(age) / 3600 )) hours old, $(wc -c < "$FILE" | tr -d ' ') bytes, note: $([ -f "$META" ] && cat "$META" || echo "none (the page will not use this cache)")"; else echo "ALAS cache: none ($FILE)"; fi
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
# The repository's own list says which checksum the updateinfo file must have. A file that does not match it is not the file Amazon published.
REPOMD="$(curl -fsS -m 60 "${BASE%/}/repodata/repomd.xml")"
BLOCK="$(printf '%s\n' "$REPOMD" | awk '/<data type="updateinfo">/{f=1} f{print} /<\/data>/{f=0}')"
WANT="$(printf '%s\n' "$BLOCK" | grep -o '<checksum type="sha256">[0-9a-fA-F]\{64\}</checksum>' | head -1 | sed 's/.*">\(.*\)<.*/\1/' | tr 'A-F' 'a-f' || true)"
HREF="$(printf '%s\n' "$BLOCK" | grep -o '<location href="[^"]*"' | head -1 | sed 's/.*href="\(.*\)"/\1/' || true)"
[ -n "$WANT" ] || { echo "repomd.xml has no sha256 for updateinfo. Cache not changed." >&2; exit 1; }
case "$HREF" in repodata/*.xml.gz) ;; *) echo "repomd.xml names an unexpected updateinfo file. Cache not changed." >&2; exit 1 ;; esac
case "${HREF#repodata/}" in */*|*..*) echo "repomd.xml names an unexpected updateinfo file. Cache not changed." >&2; exit 1 ;; esac
curl -fsS -m 300 -o "$TMP" "${BASE%/}/$HREF"
GOT="$(sha256 "$TMP")"
[ "$GOT" = "$WANT" ] || { echo "The download does not match the checksum in repomd.xml. Cache not changed." >&2; exit 1; }
# Keep the old cache unless the new file is a real, whole feed.
gunzip -t "$TMP"
START="$(gunzip -c "$TMP" | head -c 4096 || true)"
case "$START" in *"<updates"*) ;; *) echo "The download is not an updateinfo feed. Cache not changed." >&2; exit 1 ;; esac
# The feed's own newest `updated` date: the age of what it knows, written in the note.
NEWEST="$(gunzip -c "$TMP" | grep -o '<updated [^>]*date="[^"]*"' | sed 's/.*date="\([^"]*\)"/\1/' | sort | tail -1 || true)"
[ -n "$NEWEST" ] || { echo "The feed names no updated date. Cache not changed." >&2; exit 1; }
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
TMP_META="$(mktemp "$META.XXXXXX")"
trap 'rm -f "$TMP" "$TMP_META"' EXIT
printf '{"sha256":"%s","newestUpdated":"%s","fetchedAt":"%s"}\n' "$GOT" "$NEWEST" "$NOW" > "$TMP_META"
# The note first, then the file: a reader that sees the new note with the old file finds a checksum mismatch and uses no cache, never a wrong age.
mv "$TMP_META" "$META"
mv "$TMP" "$FILE"
trap - EXIT
echo "ALAS cache refreshed: $FILE, $(wc -c < "$FILE" | tr -d ' ') bytes, checksum matches repomd.xml, newest advisory $NEWEST."
