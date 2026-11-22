// Exploit intel per CVE number (Goal G, milestone 1, Issue #545): is it on the CISA list of flaws that attackers use (KEV),
// and what does EPSS (FIRST's chance of an attack in the next 30 days, 0 to 1) say?
// Pure: no network, no file system. `bridge/intel.ts` reads the two public feeds and keeps the cache. Input is untrusted.
// A source that was not read is "not-read": never "not listed" and never a score of 0 (the call of milestone 2 may not say Defer then).
import { parseCisaList } from "./oss.ts";

export const CVE_ID = /^CVE-\d{4}-\d{4,7}$/;

/** On the CISA KEV list (and the day it was added), not on it, or the list was not read. */
export type KevIntel = { state: "listed"; since: string } | { state: "not-listed" } | { state: "not-read" };
/** An EPSS score with its percentile and the day of the score; FIRST has no score for this CVE yet; or the source was not read. */
export type EpssIntel = { state: "scored"; score: number; percentile: number; date: string } | { state: "no-score" } | { state: "not-read" };
export interface CveIntel { cve: string; kev: KevIntel; epss: EpssIntel }

/** One EPSS answer of FIRST for one CVE number. */
export interface EpssScore { score: number; percentile: number; date: string }

/** FIRST's EPSS API takes a list of CVE numbers in the URL; this many at a time keeps the URL short. */
export const EPSS_BATCH = 50;
export const EPSS_URL = "https://api.first.org/data/v1/epss";
/** Initial lab policy (Goal G, versioned in `app/src/core/call.ts`): not a scientific boundary. FIRST names no universal EPSS threshold. */
export const EPSS_NOW = 0.1;
export const EPSS_PLAN = 0.01;
export const KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

/** The valid, different CVE numbers of a list, in capitals, in the order they were first named. */
export function cleanCves(list: unknown[]): string[] {
  const out: string[] = [];
  for (const v of list) {
    const c = typeof v === "string" ? v.trim().toUpperCase() : "";
    if (CVE_ID.test(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

/** The URL of one EPSS read for these (already clean) CVE numbers. */
export const epssUrl = (cves: string[]): string => `${EPSS_URL}?cve=${cves.join(",")}`;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const unit = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d(\.\d+)?$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
};

/**
 * FIRST's answer -> CVE number -> score. A CVE that FIRST does not list is simply absent (the caller says "no score").
 * A malformed answer (not "OK", a row that is not a plain CVE, score or day) THROWS: it is "not read", never "no score" or 0.
 */
export function parseEpss(body: unknown): Map<string, EpssScore> {
  const b = body as { status?: unknown; data?: unknown } | null;
  if (!b || typeof b !== "object" || b.status !== "OK" || !Array.isArray(b.data)) throw new Error("EPSS: not an OK answer");
  const out = new Map<string, EpssScore>();
  for (const r of b.data as { cve?: unknown; epss?: unknown; percentile?: unknown; date?: unknown }[]) {
    const cve = typeof r?.cve === "string" ? r.cve.toUpperCase() : "";
    const score = unit(r?.epss), percentile = unit(r?.percentile), date = typeof r?.date === "string" ? r.date.slice(0, 10) : "";
    if (!CVE_ID.test(cve) || score === null || percentile === null || !ISO_DAY.test(date)) throw new Error("EPSS: malformed row");
    out.set(cve, { score, percentile, date });
  }
  return out;
}

/** The CISA list -> CVE number -> the day CISA added it. Throws on an empty or malformed list (the list is then "not read"). */
export const parseKev = parseCisaList;

/**
 * The intel of each CVE number. `kev`: the list, or null when it was not read. `epss`: the scores of the CVEs that were asked,
 * or null when EPSS was not read; a CVE that was asked but is absent has "no-score". `epssAsked` tells which were asked
 * (a CVE that was never asked is "not-read", not "no-score").
 */
export function intelFor(
  cves: string[], kev: Map<string, string> | null, epss: Map<string, EpssScore> | null, epssAsked: ReadonlySet<string> | null,
  stale: { kev?: boolean; epss?: ReadonlySet<string> } = {},
): CveIntel[] {
  return cves.map((cve) => {
    const since = kev?.get(cve);
    // Old evidence may only raise concern: an old "not listed" is not a fact any more.
    const k: KevIntel = !kev ? { state: "not-read" } : since !== undefined ? { state: "listed", since } : stale.kev ? { state: "not-read" } : { state: "not-listed" };
    const s = epss?.get(cve);
    const oldLow = !!s && !!stale.epss?.has(cve) && s.score < EPSS_PLAN;
    const e: EpssIntel = !epss || !epssAsked?.has(cve) || oldLow ? { state: "not-read" } : s ? { state: "scored", ...s } : stale.epss?.has(cve) ? { state: "not-read" } : { state: "no-score" };
    return { cve, kev: k, epss: e };
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "29 Sep 2025", the same on every computer. */
export const dayText = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/** The score as a person reads it: 0.43 is "43%"; under one in a thousand is "<0.1%". */
export const epssPercent = (score: number): string => (score > 0 && score < 0.001 ? "<0.1%" : `${Math.round(score * 1000) / 10}%`);

/** "On the CISA list since 3 Mar 2024", "Not on the CISA list", or "CISA list not read". */
export const kevText = (k: KevIntel): string =>
  k.state === "listed" ? `On the CISA list since ${dayText(k.since)}` : k.state === "not-listed" ? "Not on the CISA list" : "CISA list not read";

/** "EPSS 43% (98th percentile, 21 Nov 2026)", "EPSS: no score yet", or "EPSS not read". */
export const epssText = (e: EpssIntel): string =>
  e.state === "scored" ? `EPSS ${epssPercent(e.score)} (percentile ${Math.round(e.percentile * 100)}, ${dayText(e.date)})` : e.state === "no-score" ? "EPSS: no score yet" : "EPSS not read";

/** One short line for a row: both sources, the way the page and the log say them. */
export const intelLine = (i: CveIntel): string => `${i.cve}: ${kevText(i.kev)}; ${epssText(i.epss)}.`;

/** The CVE numbers of a text like "CVE-2024-1, CVE-2024-22" (a fix's `cves` field), cleaned. */
export const cvesOf = (text: string): string[] => cleanCves(text.match(/CVE-\d{4}-\d{4,7}/gi) ?? []);

// ---------- reading an intel list that came from the bridge (untrusted) ----------
const KEY = /^[A-Za-z0-9-]{3,40}$/; // a CVE number, or a MOCK sample key such as "SAMPLE-CVE-1"
const kevOf = (v: unknown): KevIntel => {
  const k = v as { state?: unknown; since?: unknown } | null;
  if (k?.state === "listed" && typeof k.since === "string" && ISO_DAY.test(k.since.slice(0, 10))) return { state: "listed", since: k.since.slice(0, 10) };
  return k?.state === "not-listed" ? { state: "not-listed" } : { state: "not-read" };
};
const epssOf = (v: unknown): EpssIntel => {
  const e = v as { state?: unknown; score?: unknown; percentile?: unknown; date?: unknown } | null;
  if (e?.state === "scored") {
    const score = unit(e.score), percentile = unit(e.percentile), date = typeof e.date === "string" ? e.date.slice(0, 10) : "";
    if (score !== null && percentile !== null && ISO_DAY.test(date)) return { state: "scored", score, percentile, date };
  }
  return e?.state === "no-score" ? { state: "no-score" } : { state: "not-read" };
};

/** The intel list of a bridge answer, by key. Anything odd is dropped or becomes "not-read": never a score and never "not listed". */
export function readIntelList(list: unknown): Map<string, CveIntel> {
  const out = new Map<string, CveIntel>();
  if (!Array.isArray(list)) return out;
  for (const r of list as { cve?: unknown; kev?: unknown; epss?: unknown }[]) {
    const cve = typeof r?.cve === "string" ? r.cve.trim().toUpperCase() : "";
    if (KEY.test(cve) && !out.has(cve)) out.set(cve, { cve, kev: kevOf(r.kev), epss: epssOf(r.epss) });
  }
  return out;
}

/** The intel of each named CVE number: what the list has, else "not-read" for both sources. */
export const intelOfCves = (cves: string[], by: Map<string, CveIntel>): CveIntel[] =>
  cves.map((cve) => by.get(cve.toUpperCase()) ?? { cve, kev: { state: "not-read" }, epss: { state: "not-read" } });

/** One short line for a fix or a patch that names several CVE numbers: the most worrying of them, with the count. */
export function intelSummary(list: CveIntel[]): string {
  if (!list.length) return "";
  const kev = list.filter((i) => i.kev.state === "listed");
  const unreadKev = list.some((i) => i.kev.state === "not-read");
  const scores = list.flatMap((i) => (i.epss.state === "scored" ? [i.epss.score] : []));
  const unreadEpss = list.some((i) => i.epss.state === "not-read");
  const unreadKevCount = list.filter((i) => i.kev.state === "not-read").length;
  const kevPart = kev.length ? `On the CISA list${list.length > 1 ? ` (${kev.length} of ${list.length}${unreadKevCount ? `; ${unreadKevCount} not read` : ""})` : ` since ${dayText((kev[0].kev as { since: string }).since)}`}` : unreadKev ? "CISA list not read" : "Not on the CISA list";
  const unreadCount = list.filter((i) => i.epss.state === "not-read").length;
  const epssPart = scores.length ? `EPSS ${epssPercent(Math.max(...scores))}${list.length > 1 ? (unreadCount ? ` (highest of those read; ${unreadCount} not read)` : " (highest)") : ""}` : unreadEpss ? "EPSS not read" : "EPSS: no score yet";
  return `${kevPart} · ${epssPart}`;
}

// ---------- how old the evidence is (what the bridge read, and when) ----------
export interface IntelSourceState { revision?: string; readAt: string | null; fromCache: boolean; ok: boolean }
export interface IntelSources { kev: IntelSourceState; epss: IntelSourceState }

const readAtText = (iso: string | null): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? `${dayText(iso!)} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC` : "";
};
const sourceText = (name: string, s: IntelSourceState): string => {
  if (!s.readAt) return `${name} not read`; // also when there was nothing to read (no CVE numbers)
  const at = readAtText(s.readAt);
  return `${name}${s.revision ? ` ${s.revision}` : ""} read${at ? ` ${at}` : ""}${s.fromCache ? " (from cache)" : ""}${s.ok ? "" : ", partly not read"}`;
};
/** One plain line for a page: which sources were read, when, and whether from the cache. A missing answer says "not read". */
export const intelAgeLine = (s?: IntelSources | null): string =>
  s?.kev && s?.epss ? `Exploit intel: ${sourceText("CISA list", s.kev)}; ${sourceText("EPSS", s.epss)}.` : "Exploit intel: not read.";
