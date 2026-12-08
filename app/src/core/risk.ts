// Goal R (#605): when a list must be cut, what attackers are known to use comes first: on the CISA list, then what EPSS
// and the rating say cannot wait, in the tiers of the call rule. And the cut says what it left out. Pure, no AWS call and no read of a feed: the caller gives the
// evidence it already read. A number that was not read is "not known", never "low".
import { EPSS_NOW, EPSS_PLAN } from "./call.ts";
import { epssPercent, type CveIntel } from "./intel.ts";

interface Risk { listed: boolean; epss: number; kevRead: boolean; epssRead: boolean; /** Every number has a score. */ scored: boolean }

function riskOf(cves: string[], by: Map<string, CveIntel>): Risk {
  const out: Risk = { listed: false, epss: -1, kevRead: true, epssRead: true, scored: cves.length > 0 };
  for (const cve of cves) {
    const i = by.get(cve.toUpperCase());
    if (i?.kev.state === "listed") out.listed = true;
    if (!i || i.kev.state === "not-read") out.kevRead = false;
    if (!i || i.epss.state === "not-read") out.epssRead = false;
    if (i?.epss.state === "scored") out.epss = Math.max(out.epss, i.epss.score);
    else out.scored = false;
  }
  return out;
}

const byCve = (intel: CveIntel[]): Map<string, CveIntel> => new Map(intel.map((i) => [i.cve, i]));

/** The rating as a rank: critical first. An unknown rating ranks with high, so it never falls to the end of a cut list. */
export const ratingRank = (rating: string | undefined): number =>
  ({ critical: 0, important: 1, high: 1, medium: 2, moderate: 2, low: 3, minor: 3, negligible: 3 })[(rating ?? "").toLowerCase()] ?? 1;

/**
 * The tiers of the call rule (call.ts), so a cut never keeps a row the rule would defer before one it would not:
 * 0 on the CISA list; 1 EPSS high enough to patch now; 2 anything that cannot be deferred (high, critical or unknown
 * rating, EPSS high enough to plan, or a number with no score or not read); 3 the rest.
 */
function tierOf(risk: Risk, rank: number): number {
  if (risk.listed) return 0;
  if (risk.epss >= EPSS_NOW) return 1;
  return rank <= 1 || risk.epss >= EPSS_PLAN || !risk.scored || !risk.kevRead ? 2 : 3;
}

/**
 * The rows in the order a cut must keep them: by tier; then EPSS and rating where something is urgent (tiers 0 and 1), and
 * rating before EPSS elsewhere, so a missing score never puts a critical row under a low one. With no evidence read at all
 * the order does not change.
 */
export function riskFirst<T>(rows: T[], cvesOf: (row: T) => string[], intel: CveIntel[], rank: (row: T) => number): T[] {
  if (!intel.some((i) => i.kev.state !== "not-read" || i.epss.state !== "not-read")) return rows;
  const by = byCve(intel);
  return rows
    .map((row) => {
      const risk = riskOf(cvesOf(row), by), r = rank(row);
      return { row, risk, rank: r, tier: tierOf(risk, r) };
    })
    .sort((a, b) => a.tier - b.tier || (a.tier < 2 ? b.risk.epss - a.risk.epss || a.rank - b.rank : a.rank - b.rank || b.risk.epss - a.risk.epss))
    .map((x) => x.row);
}

/** What a cut left out, in the evidence that was read. */
export interface LeftOut {
  count: number;
  /** Left-out rows with a CVE number on the CISA list. */
  listed: number;
  /** false: at least one left-out CVE number was not checked against the CISA list. */
  listRead: boolean;
  /** The highest EPSS left out (0 to 1); null: none has a score, or not every number was read. */
  topEpss: number | null;
  epssRead: boolean;
}

export function leftOut<T>(rows: T[], cvesOf: (row: T) => string[], intel: CveIntel[]): LeftOut {
  const by = byCve(intel);
  const risks = rows.map((row) => riskOf(cvesOf(row), by));
  const epssRead = risks.every((r) => r.epssRead);
  const top = Math.max(-1, ...risks.map((r) => r.epss));
  return { count: rows.length, listed: risks.filter((r) => r.listed).length, listRead: risks.every((r) => r.kevRead), topEpss: epssRead && top >= 0 ? top : null, epssRead };
}

/** Two plain sentences about the rows that are not shown. */
export function leftOutWords(l: LeftOut): string {
  const list = l.listed
    ? `${l.listed} of those not shown ${l.listed === 1 ? "is" : "are"} on the CISA list of flaws that attackers use.`
    : l.listRead ? "No CVE number of those not shown is on the CISA list." : "Whether any of those not shown is on the CISA list is not known.";
  const epss = l.topEpss !== null ? `Highest EPSS not shown: ${epssPercent(l.topEpss)}.` : l.epssRead ? "None of those not shown has an EPSS score." : "Highest EPSS not shown: not known.";
  return `${list} ${epss}`;
}
