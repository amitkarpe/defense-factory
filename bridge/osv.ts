// Reads OSV.dev (the public Open Source Vulnerabilities database) for npm, pip and maven parts (Goal 20 phase B M4, Issue #99, FUTURE row 32).
// Read-only GET requests, no token, no account. Only public CVE numbers and OSV ids leave this Mac. A record is cached outside Git, so a day later
// (or with no network) the page still has data; a cache older than 7 days is no source (the page applies that rule). Nothing here writes to OSV.dev.

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { CLOCK_SKEW_MS, inFuture } from "../app/src/core/alas.ts";
import { OSV_ID, osvIndexOf, type OsvFeed } from "../app/src/core/osv.ts";

const API = "https://api.osv.dev/v1/vulns/";
const MAX_BYTES = 1024 * 1024;
const MAX_ALIASES = 5;
const FRESH_MS = 24 * 3600 * 1000;
const TIMEOUT_MS = 8000;
/** File times can be coarse on some file systems. */
const FILE_SKEW_MS = 2000;

/** The cache folder. DF_OSV_DIR overrides it. */
export const osvDir = (env: NodeJS.ProcessEnv = process.env): string => env.DF_OSV_DIR || join(homedir(), ".AGENTS-temp", "defense-factory", "osv");

interface Cached { fetchedAt: string; records: unknown[] }
const CVE = /^CVE-\d{4}-\d{4,7}$/i;

/** One JSON record, or null: not found, a bad answer, too big, or no network. */
async function get(id: string, fetcher: typeof fetch): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetcher(`${API}${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const body = await res.text();
    if (body.length > MAX_BYTES) return null;
    const json = JSON.parse(body);
    return json && typeof json === "object" && !Array.isArray(json) ? json : null;
  } catch { return null; }
}

/** The records for one CVE number: its OSV alias records (GHSA, PYSEC), from a cache of a day or less, else from OSV.dev, else from an older cache. */
async function recordsFor(cve: string, fetcher: typeof fetch, dir: string, now: number): Promise<Cached | null> {
  const file = join(dir, `${cve}.json`);
  let old: Cached | null = null;
  try {
    const c = JSON.parse(readFileSync(file, "utf8")) as Cached;
    // The time in the file is the age of the data. A time that is ahead of the clock, or newer than the file that holds it, was not written by this code
    // (a copy, a planted file or a wrong clock): it would pass for fresh for ever, so the cache is no source and is read again from OSV.dev.
    if (typeof c?.fetchedAt === "string" && Array.isArray(c.records) && !inFuture(c.fetchedAt, new Date(now)) && Date.parse(c.fetchedAt) <= statSync(file).mtimeMs + FILE_SKEW_MS) old = c;
  } catch { /* no cache */ }
  if (old && now - Date.parse(old.fetchedAt) <= FRESH_MS) return old;
  const head = await get(cve, fetcher);
  if (!head) return old;
  const aliases = (Array.isArray(head.aliases) ? head.aliases : []).filter((a): a is string => typeof a === "string" && OSV_ID.test(a)).slice(0, MAX_ALIASES);
  const records = (await Promise.all(aliases.map((a) => get(a, fetcher)))).filter((r): r is Record<string, unknown> => !!r);
  if (!records.length && !aliases.length) return old ?? { fetchedAt: new Date(now).toISOString(), records: [] };
  if (records.length < aliases.length) return old; // a record could not be read: do not cache half an answer
  const fresh = { fetchedAt: new Date(now).toISOString(), records };
  try { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(fresh)); } catch { /* a cache that cannot be written is only a cache */ }
  return fresh;
}

/** The OSV index for these CVE numbers and the time of the OLDEST data in it, or null when OSV.dev and the cache gave nothing. */
export async function osvFor(cves: string[], opts: { fetcher?: typeof fetch; dir?: string; now?: number } = {}): Promise<OsvFeed | null> {
  const { fetcher = fetch, dir = osvDir(), now = Date.now() } = opts;
  const ids = [...new Set(cves.filter((c) => CVE.test(c)).map((c) => c.toUpperCase()))];
  const byCve: Record<string, unknown[]> = {};
  let oldest = Infinity;
  for (const cve of ids) {
    const got = await recordsFor(cve, fetcher, dir, now);
    if (!got) continue;
    byCve[cve] = got.records;
    oldest = Math.min(oldest, Date.parse(got.fetchedAt) || 0);
  }
  return Object.keys(byCve).length ? { fetchedAt: new Date(oldest).toISOString(), index: osvIndexOf(byCve) } : null;
}

/**
 * For the Audit tab: can OSV.dev be reached now (one small read of a public record), and when was the newest record cached.
 * The cache time is the time of the newest file; a file dated in the future is not counted. Nothing is written.
 */
export async function osvStatus(opts: { fetcher?: typeof fetch; dir?: string; now?: number } = {}): Promise<{ reachable: boolean; cachedAt: string | null }> {
  const { fetcher = fetch, dir = osvDir(), now = Date.now() } = opts;
  const reachable = (await get("GHSA-35jh-r3h4-6jhm", fetcher)) !== null;
  let newest = 0;
  try { for (const f of readdirSync(dir)) if (/^CVE-\d{4}-\d{4,7}\.json$/.test(f)) { const at = statSync(join(dir, f)).mtimeMs; if (at - now <= CLOCK_SKEW_MS) newest = Math.max(newest, at); } } catch { /* no cache folder */ }
  return { reachable, cachedAt: newest ? new Date(newest).toISOString() : null };
}
