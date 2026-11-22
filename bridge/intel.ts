// Exploit intel for CVE numbers (Goal G, milestone 1, Issue #545): the CISA KEV list and FIRST's EPSS scores, read from the two public
// feeds (no account, no key) and kept in a small cache on this Mac, outside Git. Read-only: it changes nothing anywhere else.
// KEV is one file (about 2 MB): used for 6 hours. EPSS is asked per CVE number in batches: used for 24 hours.
// A feed that cannot be read falls back to the cache for a limited time (KEV 24 hours, EPSS 72 hours); after that the source is
// "not read", never "not listed" and never a score of 0 (app/src/core/intel.ts).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cleanCves, EPSS_BATCH, epssUrl, intelFor, KEV_URL, parseEpss, parseKev, type CveIntel, type EpssScore } from "../app/src/core/intel.ts";

const HOUR = 3600_000;
export const KEV_FRESH_MS = 6 * HOUR, KEV_STALE_OK_MS = 24 * HOUR;
export const EPSS_FRESH_MS = 24 * HOUR, EPSS_STALE_OK_MS = 72 * HOUR;
/** The most CVE numbers one read answers; the rest are "not read". */
export const MAX_CVES = 200;
const TIMEOUT_MS = 30_000;

export const intelDir = (env: NodeJS.ProcessEnv = process.env): string => env.DF_INTEL_DIR || join(homedir(), ".AGENTS-temp", "defense-factory", "intel");

export interface IntelDeps { fetch?: typeof fetch; now?: () => number; dir?: string }
export interface SourceState { readAt: string | null; /** true: this read came from the cache because the feed could not be read just now. */ fromCache: boolean; ok: boolean }
export interface IntelAnswer { intel: CveIntel[]; sources: { kev: SourceState; epss: SourceState }; tooMany: string[] }

interface KevFile { at: number; added: [string, string][] }
interface EpssFile { [cve: string]: { at: number; score?: number; percentile?: number; date?: string } }

function readJson<T>(file: string): T | null { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return null; } }
function writeJson(dir: string, name: string, value: unknown): void {
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = join(dir, `${name}.${process.pid}.tmp`);
    writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    renameSync(tmp, join(dir, name));
  } catch { /* a cache that cannot be written only costs a new read next time */ }
}
const validKev = (f: KevFile | null): f is KevFile => !!f && typeof f.at === "number" && Array.isArray(f.added) && f.added.every((p) => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string");

async function getJson(ask: typeof fetch, url: string): Promise<unknown> {
  const res = await ask(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** The KEV list: the cache while fresh, else a new read, else the cache while it is not too old, else null (not read). */
async function kevList(ask: typeof fetch, now: number, dir: string): Promise<{ list: Map<string, string> | null; state: SourceState }> {
  const cached = readJson<KevFile>(join(dir, "kev.json"));
  const have = validKev(cached) && cached.at <= now ? cached : null;
  if (have && now - have.at < KEV_FRESH_MS) return { list: new Map(have.added), state: { readAt: new Date(have.at).toISOString(), fromCache: false, ok: true } };
  try {
    const list = parseKev(await getJson(ask, KEV_URL));
    writeJson(dir, "kev.json", { at: now, added: [...list] } satisfies KevFile);
    return { list, state: { readAt: new Date(now).toISOString(), fromCache: false, ok: true } };
  } catch {
    if (have && now - have.at < KEV_STALE_OK_MS) return { list: new Map(have.added), state: { readAt: new Date(have.at).toISOString(), fromCache: true, ok: true } };
    return { list: null, state: { readAt: null, fromCache: false, ok: false } };
  }
}

/** EPSS for these CVE numbers: fresh cache entries, new reads for the rest, old cache entries (not too old) when a read fails. */
async function epssScores(ask: typeof fetch, now: number, dir: string, cves: string[]): Promise<{ scores: Map<string, EpssScore>; asked: Set<string>; state: SourceState }> {
  const file: EpssFile = readJson<EpssFile>(join(dir, "epss.json")) ?? {};
  const scores = new Map<string, EpssScore>(), asked = new Set<string>();
  const take = (cve: string) => {
    const e = file[cve];
    asked.add(cve);
    if (e && typeof e.score === "number" && typeof e.percentile === "number" && typeof e.date === "string") scores.set(cve, { score: e.score, percentile: e.percentile, date: e.date });
  };
  const usable = (cve: string, limit: number) => { const e = file[cve]; return !!e && typeof e.at === "number" && e.at <= now && now - e.at < limit; };
  const todo = cves.filter((c) => !usable(c, EPSS_FRESH_MS));
  for (const c of cves) if (usable(c, EPSS_FRESH_MS)) take(c);
  let failed = false, usedOld = false, newest = 0;
  for (let i = 0; i < todo.length; i += EPSS_BATCH) {
    const batch = todo.slice(i, i + EPSS_BATCH);
    try {
      const got = parseEpss(await getJson(ask, epssUrl(batch)));
      for (const c of batch) { const s = got.get(c); file[c] = s ? { at: now, ...s } : { at: now }; take(c); }
      newest = now;
    } catch {
      failed = true;
      for (const c of batch) if (usable(c, EPSS_STALE_OK_MS)) { take(c); usedOld = true; }
    }
  }
  if (todo.length && newest) writeJson(dir, "epss.json", file);
  const ok = cves.length === 0 || cves.every((c) => asked.has(c));
  const times = cves.map((c) => file[c]?.at).filter((t): t is number => typeof t === "number");
  return { scores, asked, state: { readAt: times.length ? new Date(Math.min(...times)).toISOString() : null, fromCache: failed && usedOld, ok } };
}

/** The intel of up to MAX_CVES CVE numbers. Never throws: what cannot be read is "not-read". */
export async function readIntel(cvesIn: unknown[], deps: IntelDeps = {}): Promise<IntelAnswer> {
  const ask = deps.fetch ?? fetch, now = (deps.now ?? Date.now)(), dir = deps.dir ?? intelDir();
  const all = cleanCves(cvesIn), cves = all.slice(0, MAX_CVES);
  // Nothing to look up: no feed is read (an unreachable feed would otherwise cost its whole timeout for no answer).
  if (!all.length) return { intel: [], sources: { kev: { readAt: null, fromCache: false, ok: true }, epss: { readAt: null, fromCache: false, ok: true } }, tooMany: [] };
  const [kev, epss] = await Promise.all([kevList(ask, now, dir), epssScores(ask, now, dir, cves)]);
  const intel = intelFor(all, kev.list, epss.scores, epss.asked);
  return { intel, sources: { kev: kev.state, epss: epss.state }, tooMany: all.slice(MAX_CVES) };
}
