#!/usr/bin/env bash
# Saves the whole Systems Manager software inventory of one server as one file for affected.sh. The AWS command gives 50
# packages a page, so this asks for every page. Read only. It uses your own AWS profile and Region.
#   lab/tools/ssm-inventory.sh i-0123456789abcdef0 web1.json
set -euo pipefail
[ "$#" = 2 ] || { echo "Usage: $0 INSTANCE_ID OUT_FILE" >&2; exit 2; }
pages="$(mktemp -d)"
trap 'rm -rf "$pages"' EXIT
token=""
n=0
while :; do
  n=$((n + 1))
  [ "$n" -le 200 ] || { echo "STOP: more than 200 pages." >&2; exit 1; }
  page="$pages/$(printf '%04d' "$n").json"
  if [ -n "$token" ]; then
    aws ssm list-inventory-entries --instance-id "$1" --type-name AWS:Application --max-results 50 --next-token "$token" --output json >"$page"
  else
    aws ssm list-inventory-entries --instance-id "$1" --type-name AWS:Application --max-results 50 --output json >"$page"
  fi
  token="$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8")).NextToken || "")' "$page")"
  [ -n "$token" ] || break
done
node -e '
const fs = require("node:fs"), path = require("node:path");
const [dir, out] = process.argv.slice(1);
const pages = fs.readdirSync(dir).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const Entries = pages.flatMap((p) => p.Entries ?? []);
if (!Entries.length) { console.error("STOP: Systems Manager has no software inventory for this server."); process.exit(1); }
fs.writeFileSync(out, JSON.stringify({ CaptureTime: pages[0].CaptureTime, Entries }) + "\n", { mode: 0o600 });
console.log(`${Entries.length} packages saved in ${out}`);
' "$pages" "$2"
