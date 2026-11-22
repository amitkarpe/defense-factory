// Exploit intel for CVE numbers (Goal G, milestone 1, Issue #545): the CISA KEV list and FIRST's EPSS scores, read from the two public
// feeds (no account, no key) and kept in a small cache on this Mac, outside Git. Read-only: it changes nothing anywhere else.
// KEV is one file (about 2 MB): used for 6 hours. EPSS is asked per CVE number in batches: used for 24 hours.
// A feed that cannot be read falls back to the cache for a limited time (KEV 24 hours, EPSS 72 hours). Old evidence may only RAISE concern:
// an old "on the list" and an old score of 1% or more are kept; an old "not listed" and an old score under 1% become "not read".
// After the limit the source is "not read" too, never "not listed" and never a score of 0 (app/src/core/intel.ts).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cleanCves, EPSS_BATCH, epssUrl, intelFor, KEV_URL, parseEpss, parseKev, type CveIntel, type EpssScore } from "../app/src/core/intel.ts";

const HOUR = 3600_000;
export const KEV_FRESH_MS = 6 * HOUR, KEV_STALE_OK_MS = 24 * HOUR;
export const EPSS_FRESH_MS = 24 * HOUR, EPSS_STALE_OK_MS = 72 * HOUR;
/** The most CVE numbers one read answers; the rest are "not read". */
export const MAX_CVES = 3000; // the real lab run (Goal G, M4) listed 2433 CVE numbers on 99 patches: at 200, 65 of 99 rows read "EPSS not read"
const TIMEOUT_MS = 30_000;

export const intelDir = (env: NodeJS.ProcessEnv = process.env): string => env.DF_INTEL_DIR || join(homedir(), ".AGENTS-temp", "defense-factory", "intel");

export interface IntelDeps { fetch?: typeof fetch; now?: () => number; dir?: string }
export interface SourceState { /** The CISA catalog version and release day (KEV only). */ revision?: string; readAt: string | null; /** true: this read came from the cache because the feed could not be read just now. */ fromCache: boolean; ok: boolean }
export interface IntelAnswer { intel: CveIntel[]; sources: { kev: SourceState; epss: SourceState }; tooMany: string[] }

interface KevFile { at: number; added: [string, string][]; rev?: string }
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

/** "2026.11.19, released 2026-11-19" from the feed's own fields; plain text only, or "". */
const revisionOf = (body: unknown): string => {
  const b = body as { catalogVersion?: unknown; dateReleased?: unknown } | null;
  const t = (v: unknown) => (typeof v === "string" && /^[\w .:+-]{1,40}$/.test(v) ? v : "");
  const v = t(b?.catalogVersion), d = t(b?.dateReleased).slice(0, 10);
  return [v, d && `released ${d}`].filter(Boolean).join(", ");
};

/** The KEV list: the cache while fresh, else a new read, else the cache while it is not too old (`stale`), else null (not read). */
async function kevList(ask: typeof fetch, now: number, dir: string): Promise<{ list: Map<string, string> | null; stale: boolean; state: SourceState }> {
  const cached = readJson<KevFile>(join(dir, "kev.json"));
  const have = validKev(cached) && cached.at <= now ? cached : null;
  const rev = have?.rev ? { revision: have.rev } : {};
  if (have && now - have.at < KEV_FRESH_MS) return { list: new Map(have.added), stale: false, state: { ...rev, readAt: new Date(have.at).toISOString(), fromCache: false, ok: true } };
  try {
    const body = await getJson(ask, KEV_URL);
    const list = parseKev(body), revision = revisionOf(body);
    writeJson(dir, "kev.json", { at: now, added: [...list], ...(revision ? { rev: revision } : {}) } satisfies KevFile);
    return { list, stale: false, state: { ...(revision ? { revision } : {}), readAt: new Date(now).toISOString(), fromCache: false, ok: true } };
  } catch {
    if (have && now - have.at < KEV_STALE_OK_MS) return { list: new Map(have.added), stale: true, state: { ...rev, readAt: new Date(have.at).toISOString(), fromCache: true, ok: true } };
    return { list: null, stale: false, state: { readAt: null, fromCache: false, ok: false } };
  }
}

/** EPSS for these CVE numbers: fresh cache entries, new reads for the rest, old cache entries (not too old) when a read fails. */
async function epssScores(ask: typeof fetch, now: number, dir: string, cves: string[]): Promise<{ scores: Map<string, EpssScore>; asked: Set<string>; stale: Set<string>; state: SourceState }> {
  const file: EpssFile = readJson<EpssFile>(join(dir, "epss.json")) ?? {};
  const scores = new Map<string, EpssScore>(), asked = new Set<string>(), stale = new Set<string>();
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
    // After one failed read the rest are not asked: with a dead feed, 60 batches of 30 s would hold the page for half an hour (Codex P1 on PR 549).
    if (!failed) {
      try {
        const got = parseEpss(await getJson(ask, epssUrl(batch)));
        for (const c of batch) { const s = got.get(c); file[c] = s ? { at: now, ...s } : { at: now }; take(c); }
        newest = now;
        continue;
      } catch { failed = true; }
    }
    for (const c of batch) if (usable(c, EPSS_STALE_OK_MS)) { take(c); stale.add(c); usedOld = true; }
  }
  if (todo.length && newest) writeJson(dir, "epss.json", file);
  const ok = cves.length === 0 || cves.every((c) => asked.has(c));
  const times = cves.map((c) => file[c]?.at).filter((t): t is number => typeof t === "number");
  return { scores, asked, stale, state: { readAt: times.length ? new Date(Math.min(...times)).toISOString() : null, fromCache: failed && usedOld, ok } };
}

/** The intel of up to MAX_CVES CVE numbers. Never throws: what cannot be read is "not-read". */
export async function readIntel(cvesIn: unknown[], deps: IntelDeps = {}): Promise<IntelAnswer> {
  const ask = deps.fetch ?? fetch, now = (deps.now ?? Date.now)(), dir = deps.dir ?? intelDir();
  const all = cleanCves(cvesIn), cves = all.slice(0, MAX_CVES);
  // Nothing to look up: no feed is read (an unreachable feed would otherwise cost its whole timeout for no answer).
  if (!all.length) return { intel: [], sources: { kev: { readAt: null, fromCache: false, ok: true }, epss: { readAt: null, fromCache: false, ok: true } }, tooMany: [] };
  const [kev, epss] = await Promise.all([kevList(ask, now, dir), epssScores(ask, now, dir, cves)]);
  const intel = intelFor(all, kev.list, epss.scores, epss.asked, { kev: kev.stale, epss: epss.stale });
  // Numbers beyond the cap were not asked: say so ("partly not read"), never "EPSS read".
  const tooMany = all.slice(MAX_CVES);
  return { intel, sources: { kev: kev.state, epss: tooMany.length ? { ...epss.state, ok: false } : epss.state }, tooMany };
}

/** The critical path's view of the CISA list, taken from an intel read: listed -> the day; anything not read (or not asked) is "unknown", so it counts as critical. */
export function kevLookup(cves: string[], intel: CveIntel[]): { exploited: Map<string, string>; unknown: string[] } {
  const by = new Map(intel.map((i) => [i.cve, i]));
  const exploited = new Map<string, string>(), unknown: string[] = [];
  for (const c of new Set(cves)) {
    const k = by.get(c)?.kev;
    if (k?.state === "listed") exploited.set(c, k.since); else if (k?.state !== "not-listed") unknown.push(c);
  }
  return { exploited, unknown };
}
