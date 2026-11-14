// Defense Factory: fill the OSV.dev cache for the CVE numbers of a notice (Goal 41), the second source of a fixed
// version for npm, pip and maven parts. Pilot mode on the console reads this cache only: the console calls the bridge
// and nothing else, so it never asks OSV.dev itself. Read-only, public API, no token, no account.
//
//   node lab/tools/osv-refresh.ts <notice.csv>   reads the notice's CVE numbers (at most 40) and caches their records
//
// The cache is outside Git: $DF_OSV_DIR, or ~/.AGENTS-temp/defense-factory/osv (bridge/osv.ts keeps the format).
import { readFileSync } from 'node:fs';
import { parseAdvisory } from '../../app/src/core/advisory.ts';
import { osvDir, osvFor } from '../../bridge/osv.ts';

const file = process.argv[2];
if (!file) {
  console.error('Name a notice: node lab/tools/osv-refresh.ts <notice.csv>');
  process.exit(2);
}
const { items, problems } = parseAdvisory(readFileSync(file, 'utf8'), file);
const cves = [...new Set(items.map((i) => i.cve))].slice(0, 40);
if (!cves.length) {
  console.error(`No CVE number was read from ${file}. ${problems.join(' ')}`);
  process.exit(1);
}
const feed = await osvFor(cves);
const found = feed ? Object.keys(feed.index).length : 0;
console.log(`OSV.dev: ${cves.length} CVE numbers asked, ${found} package entries cached in ${osvDir()}.`);
