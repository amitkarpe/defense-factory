// The call on one open finding (Goal G, milestone 2, Issue #545), rule version 1. Pure: the same row always gets the same call.
// It PRIORITISES patches using exploit evidence. It does not prove a flaw is exploitable, and "Defer for now" is not "safe":
// a deferred row stays an open finding with a review-by time. The two numbers (EPSS 0.10 and 0.01) are initial lab policy choices.
// Only "installed here" is known; network exposure is NOT assessed and the page says so. The call only reads; it never starts a patch.
import { dayText, epssPercent, EPSS_NOW, EPSS_PLAN, intelOfCves, type CveIntel } from "./intel.ts";
import type { FixGroup } from "./match.ts";

export const CALL_RULE_VERSION = 1;
export type Call = "patch-now" | "plan" | "investigate" | "defer" | "no-fix";
export const CALL_WORDS: Record<Call, string> = { "patch-now": "Patch now", plan: "Plan", investigate: "Plan: check missing evidence", defer: "Defer for now", "no-fix": "No fix yet: watch" };
export { EPSS_NOW, EPSS_PLAN };

/** Installed here and the affected version not confirmed ("yes"), not installed or not affected ("no"), or not known ("unknown"). */
export type Affected = "yes" | "no" | "unknown";
export interface CallInput {
  affected: Affected;
  /** The rating of the notice or the scanner ("Critical", "high", "Important", ...); empty means not known. */
  severity?: string;
  /** Goal H (#551): false when the scanner lists no fixed version. Nothing can be applied, so the call is "No fix yet: watch". Absent means a fix exists. */
  hasFix?: boolean;
  /** Intel per CVE number. Evidence that is too old to lower concern already arrives as "not-read" (see `intelFor`). */
  intel: CveIntel[];
}
/** How long a recommended Defer may stand before a person looks at it again (rule version 1). */
export const DEFER_REVIEW_DAYS = 7;
export interface CallAnswer { call: Call; reason: string; /** Only a Defer: the days until its review-by time. */ reviewDays?: number }

/** A fix group keeps only its urgency: urgent is critical, soon is high or not known (treated as high, so never a Defer), routine is medium or low. */
const GROUP_RATING: Record<FixGroup["urgency"], string> = { urgent: "Critical", soon: "High", routine: "Moderate" };
/** The call on one fix group. A group exists because a server has the package, so "installed here" is yes. */
export const groupCall = (g: Pick<FixGroup, "urgency" | "servers" | "cves">, intel: CveIntel[]): CallAnswer | null =>
  callFor({ affected: g.servers.length ? "yes" : "unknown", severity: GROUP_RATING[g.urgency], intel });
/** The calls a proof keeps, one line for each approved group, from the evidence the match was read with. */
export const proofCalls = (chosen: FixGroup[], intel: CveIntel[]): string[] => {
  const by = new Map(intel.map((i) => [i.cve.toUpperCase(), i]));
  return chosen.flatMap((g) => {
    const answer = groupCall(g, intelOfCves(g.cves, by));
    // The log import accepts a line of 600 characters at most: a proof this code writes must always import again.
    return answer ? [`${g.pkg} → ${g.fixedVersion}: ${callLine(answer)}`.slice(0, 600)] : [];
  });
};

/** The call as one plain line for a row or a log: "Patch now: why." A Defer also says when to look again. */
export const callLine = (a: CallAnswer): string => `${CALL_WORDS[a.call]}: ${a.reason}${a.reviewDays ? ` Review within ${a.reviewDays} days.` : ""}`;

/** Said on the page and in the release: what the call does NOT cover (Pro review of #545). */
export const CALL_LIMITS = "Network exposure not assessed. Installed here; affected version not confirmed. Prioritising only: a deferred row stays an open finding.";
/** Calls are made only for the rows named here; omitted findings are never counted as deferred or resolved. */
export const INPUT_FILTERED = "Calls cover only what was read: the missing patches Patch Manager listed (at most 300 rows; when the evidence is read, those on the CISA list are kept first, then what EPSS and the rating say cannot wait), scanner findings of every rating, with or without a fixed version (at most 2,000 rows; the scan page says how many it leaves out), and notice rows that match a server. Anything else is not in these counts and is not deferred or resolved.";

const HIGH = /^(critical|high|important)$/i;
/** The ratings a source gives that mean something. Any other word ("Unspecified", "UNTRIAGED", "N/A") is no rating. */
export const KNOWN_RATING = /^(critical|high|important|moderate|medium|low|minor|negligible)$/i;

/**
 * The call and one plain reason, or null when the row is not affected (it keeps its existing state, never a probability-based Defer).
 * Order: Patch now, then missing evidence, then Plan, then Defer. A source that was not read is never a reason to Defer.
 */
export function callFor(row: CallInput): CallAnswer | null {
  if (row.affected === "no") return null;
  const listed = row.intel.flatMap((i) => (i.kev.state === "listed" ? [{ cve: i.cve, since: i.kev.since }] : []));
  const scores = row.intel.flatMap((i) => (i.epss.state === "scored" ? [{ cve: i.cve, score: i.epss.score }] : []));
  const top = scores.reduce<{ cve: string; score: number } | null>((a, s) => (!a || s.score > a.score ? s : a), null);

  // Goal H (#551): a finding with no fixed version is never "Patch now" (there is no patch to apply) and is never closed: it stays open and is watched.
  if (row.hasFix === false) {
    const sev = row.severity?.trim() ? ` Rated ${row.severity.trim().toLowerCase()} by the scanner.` : "";
    const cisa = listed.length ? ` ${listed[0].cve} is on the CISA list, so look for the vendor's other protection now.` : "";
    return { call: "no-fix", reason: `No fixed version exists yet, so there is nothing to apply.${sev}${cisa} Still an open finding: check again for a fix.` };
  }
  if (row.affected === "unknown") {
    const hint = listed.length ? ` ${listed[0].cve} is on the CISA list, so check this first.` : "";
    return { call: "investigate", reason: `We cannot confirm the package is installed here.${hint}` };
  }
  if (listed.length) return { call: "patch-now", reason: `${listed[0].cve} is on the CISA list of flaws that attackers use (since ${dayText(listed[0].since)}).` };
  if (top && top.score >= EPSS_NOW) return { call: "patch-now", reason: `${top.cve} has EPSS ${epssPercent(top.score)}: a high predicted chance of an attack (a prediction, not proof for this server).` };

  if (!row.intel.length) return { call: "investigate", reason: "No CVE number to check against the CISA list and EPSS." };
  const unread = row.intel.some((i) => i.kev.state === "not-read" || i.epss.state === "not-read");
  if (unread) return { call: "investigate", reason: "The CISA list or EPSS could not be read (or is too old to rely on), so this is not deferred." };
  const noScore = row.intel.some((i) => i.epss.state === "no-score");
  if (top && top.score >= EPSS_PLAN) return { call: "plan", reason: `EPSS ${epssPercent(top.score)}: at or above ${epssPercent(EPSS_PLAN)}. Not on the CISA list.` };
  if (row.severity && HIGH.test(row.severity.trim())) return { call: "plan", reason: `Rated ${row.severity.trim().toLowerCase()} by its source. Not on the CISA list, ${top ? `EPSS ${epssPercent(top.score)}` : "no EPSS score yet"}.` };
  if (noScore) return { call: "investigate", reason: "FIRST has no EPSS score for this CVE yet, so this is not deferred." };
  if (!row.severity || !KNOWN_RATING.test(row.severity.trim())) return { call: "investigate", reason: "The rating is not known, so this is not deferred." };
  return { call: "defer", reviewDays: DEFER_REVIEW_DAYS, reason: `Not on the CISA list, EPSS ${top ? epssPercent(top.score) : "0%"}, rated ${row.severity.trim().toLowerCase()}. Recommended, not an approved exception: still an open finding.` };
}
