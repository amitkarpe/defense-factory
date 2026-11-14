// Pilot mode (Goal 41, milestone 1): the console in MOCK on a person's inventory, as `npm run pilot` was on the old
// page (docs/discovery/pilot-plan.md, option A). DF_PILOT_INVENTORY names the file, outside Git; it is read again at
// each request, so a fixed file needs no restart. The second sources are the caches on this Mac: Amazon Linux
// advisories (lab/tools/alas-refresh.sh) and OSV.dev records. The console calls out to the bridge only (A10), so it
// never asks OSV.dev itself: only what is cached counts, and the Sources page says so.
import { readFileSync, statSync } from 'node:fs';
import type { NoticeSources, PilotInfo } from '../../../contract/notice.ts';
import type { AdvisoryItem } from '../../../../app/src/core/advisory.ts';
import type { AlasFeed } from '../../../../app/src/core/alas.ts';
import { feedLines } from '../../../../app/src/core/feeds.ts';
import {
  inventoryLabel,
  MAX_INVENTORY_BYTES,
  parseInventory,
  type Inventory,
} from '../../../../app/src/core/inventory.ts';
import { ecosystemsOf, type OsvFeed } from '../../../../app/src/core/osv.ts';
import { loadAlas } from '../../../../bridge/alas.ts';
import { osvFor, osvStatus } from '../../../../bridge/osv.ts';

/** The cache only: a call that never goes out. */
const offline = (): Promise<Response> => Promise.reject(new Error('The console calls the bridge only.'));

/** The inventory, or null when pilot mode is off. A file that cannot be read is an inventory with no server. */
export function pilotInventory(env: NodeJS.ProcessEnv = process.env): Inventory | null {
  const file = env.DF_PILOT_INVENTORY;
  if (!file) return null;
  const refuse = (why: string): Inventory => ({
    servers: [],
    register: null,
    problems: [`The pilot inventory file cannot be read: ${why} Fix the file and reload.`],
  });
  let text: string;
  try {
    const info = statSync(file);
    if (!info.isFile()) return refuse('DF_PILOT_INVENTORY does not point to a file.');
    if (info.size > MAX_INVENTORY_BYTES) return refuse('The inventory file is larger than 256 KB.');
    text = readFileSync(file, 'utf8');
  } catch {
    return refuse('the file is not there.');
  }
  const inv = parseInventory(text);
  return inv.servers.length ? inv : refuse(inv.problems.join(' '));
}

/** The words a signed-out reader gets for an inventory that cannot be read: a line of the file can hold a value of
 * the file itself (a register version can be a path), so only a signed-in person reads the lines (as #272, #277). */
export const PILOT_HIDDEN = 'The pilot inventory file cannot be read. Sign in to see why.';
const hiddenLine = (_: string, i: number): string =>
  `Line ${i + 1} of the inventory file was not used. Sign in to see why.`;

export const pilotInfo = (inv: Inventory, reader = false): PilotInfo =>
  inv.servers.length
    ? { label: inventoryLabel(inv), ok: true, problems: reader ? inv.problems.map(hiddenLine) : inv.problems }
    : {
        label: 'Pilot inventory cannot be read',
        ok: false,
        problems: reader ? [PILOT_HIDDEN] : inv.problems,
      };

/** The second sources for these rows: the ALAS cache, and the OSV.dev cache for the npm, pip and maven parts. */
export async function pilotSources(
  items: AdvisoryItem[],
  inv: Inventory,
): Promise<{ alas?: AlasFeed; osv?: OsvFeed }> {
  const parts = ecosystemsOf(inv.servers.map((s) => s.packages));
  const cves = items.filter((i) => parts.has(i.pkg.toLowerCase())).map((i) => i.cve);
  const osv = cves.length ? await osvFor([...new Set(cves)], { fetcher: offline }) : null;
  return { alas: loadAlas() ?? undefined, osv: osv ?? undefined };
}

/** How fresh the two caches are, with one line each, as the old pilot page's Audit tab said it. */
export async function pilotFeeds(now = new Date()): Promise<NoticeSources> {
  const feed = loadAlas();
  const alas = { fetchedAt: feed?.fetchedAt ?? null, newestUpdated: feed?.newestUpdated ?? null };
  return {
    alas,
    inspector: { ok: null },
    lines: feedLines({ alas, osv: await osvStatus({ fetcher: offline }) }, now),
  };
}
