// A notice that says itself: "no action is needed for the service you use" (Goal 20, Issue #99, pilot row A10).
// The AI reader read the kernel versions in such a bulletin as a fix for our servers. The notice's own sentence is the answer, and a person
// sees it quoted. Pure: no network, no file system. The notice is untrusted text, so this only finds a sentence; it changes no version.

import { clean } from "./reader.ts";
import type { MatchResult } from "./match.ts";
import type { RegisterRow } from "./register.ts";

/** The services our servers run on. A "no action" sentence counts only when it names one of these, or says "these services" right after naming one. */
const SERVICE_IN_USE = /\b(?:Amazon\s+)?EC2\b/i;
/** Another service named instead: "no action for Lambda" says nothing about our servers. */
const OTHER_SERVICE = /\b(?:AWS\s+)?(?:Lambda|Fargate|S3|RDS|EKS|ECS|EBS|Lightsail|Batch|SageMaker)\b/i;
const NO_ACTION = /\bno\s+(?:customer\s+)?action\s+(?:is\s+|are\s+)?(?:required|needed|necessary)\b|\bdo(?:es)?\s+not\s+require\s+(?:any\s+)?(?:customer\s+)?action\b|\bcustomers\s+(?:do\s+not|don't)\s+need\s+to\s+(?:take\s+)?(?:any\s+)?action\b/i;
/** "unless", "except": the sentence has a condition, and a person reads it. */
const CONDITION = /\b(?:unless|except|only if|if you)\b/i;
const NOT_AFFECTED = /\bnot\s+affected\b/i;

/** The sentences of a notice, cut after a full stop or at a blank line. A line that is wrapped stays in its sentence. */
const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+|\r?\n\s*\r?\n/).map((s) => s.trim()).filter(Boolean);

const cvesOf = (words: string): string[] => [...new Set(words.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [])];
/**
 * The quote and the CVE numbers it covers. A sentence with no CVE number of its own takes the numbers of the sentence before it when that one is about
 * the service in use ("EC2 is not affected by CVE-A. No action is required for EC2." covers CVE-A only, not the whole notice: Issue #119, F8).
 */
const said = (words: string, before = ""): NoActionSaid => {
  const own = cvesOf(words);
  return { quote: clean(words).slice(0, 300), cves: own.length ? own : SERVICE_IN_USE.test(before) || NOT_AFFECTED.test(before) ? cvesOf(before) : [] };
};

/** The quoted words, and the CVE numbers they name. With none named, the sentence is about the whole notice. */
export interface NoActionSaid { quote: string; cves: string[] }

/**
 * The words of the notice that say no action is needed for the service in use, or null.
 * The sentence "no action" names EC2 itself, or says "these services" after a sentence that names EC2 and says "not affected" or "managed".
 * A sentence with a condition ("unless", "except") does not count, and neither does one that names only another service.
 */
export function noActionNotice(text: string): NoActionSaid | null {
  const all = sentences(text);
  for (let i = 0; i < all.length; i++) {
    const s = all[i];
    if (!NO_ACTION.test(s) || CONDITION.test(s)) continue;
    if (SERVICE_IN_USE.test(s)) return said(s, all[i - 1]);
    if (OTHER_SERVICE.test(s)) continue;
    const before = all[i - 1] ?? "";
    if (SERVICE_IN_USE.test(before) && NOT_AFFECTED.test(before) && !CONDITION.test(before)) return said(`${before} ${s}`);
  }
  return null;
}

/** The line for the page: what the row says, and the notice's own words. */
export const noActionReason = (quote: string): string => `No action: the notice says so. “${quote}”`;

/**
 * Applies the notice's "no action" words to the answers of the matching. The notice is ONE source, so it never clears a package that is on a server:
 * - a live finding (a fix group) is left as it is;
 * - a package that is installed and that the scanner is silent about stays "Needs a person", and its reason carries the quoted sentence;
 * - a package that no server has (every server answered) and that the register does not know: "Hosted, no action", with the quote. Two sources.
 * `quoteFor` gives the quote for a CVE number the sentence covers, or null. Rows that the sentence does not cover are not changed.
 */
export function applyNoAction(match: MatchResult, quoteFor: (cve: string) => string | null): MatchResult {
  const asked = (quote: string) => ` The notice says: “${quote}” That is one source, so a person checks.`;
  const needsPerson = match.needsPerson.map((p) => {
    const quote = p.cves.map(quoteFor).find(Boolean);
    return quote ? { ...p, reason: `${p.reason}${asked(quote)}` } : p;
  });
  const register: RegisterRow[] = [];
  for (const row of match.register ?? []) {
    const covered = row.cves.filter((c) => quoteFor(c));
    if (!covered.length) { register.push(row); continue; }
    const quote = quoteFor(covered[0])!;
    const rest = row.cves.filter((c) => !quoteFor(c));
    if (rest.length) register.push({ ...row, cves: rest });
    if (row.outcome === "not-ours") { const { before: _before, ...plain } = row; register.push({ ...plain, outcome: "hosted", cves: covered, reason: noActionReason(quote) }); }
    else if (row.outcome === "person") register.push({ ...row, cves: covered, reason: `${row.reason}${asked(quote)}` });
    else register.push({ ...row, cves: covered });
  }
  return { ...match, needsPerson, ...(match.register ? { register } : {}) };
}
