// The verdict and the score card of one finding (Goal P, milestones 1 and 2, Issue #593). Pure and browser-safe.
// The three verdict words and the five questions are those of SECURITY.md. Nothing here reads AWS, approves or closes anything.
import { KNOWN_RATING } from "./call.ts";
import { dayText, intelSummary, type CveIntel } from "./intel.ts";
import { plural } from "./plural.ts";

export type Verdict = "confirmed" | "not-actionable" | "needs-review";
export const VERDICT_WORDS: Record<Verdict, string> = { confirmed: "Confirmed", "not-actionable": "Not actionable", "needs-review": "Needs review" };

export interface VerdictInput {
  /** True only when the check that would show the finding answered. An error, no answer or a server offline is not true. */
  answered: boolean;
  /** The named targets that a scanner or a read-back shows the finding on. */
  shownOn: string[];
  /** The check answered and shows that the target is not affected, or already safe: why, in words. */
  safeBecause?: string;
  /** False when no fixed version is known. Absent means a fix is known. */
  hasFix?: boolean;
  /** Anything that makes the answer doubtful, in words. */
  doubt?: string;
}
export interface VerdictAnswer { verdict: Verdict; reason: string }

/** At most this many target names in a reason; the rest are counted. */
const NAMES_MAX = 5;
const namesText = (names: string[]): string => (names.length > NAMES_MAX ? `${names.slice(0, NAMES_MAX).join(", ")} and ${names.length - NAMES_MAX} more` : names.join(", "));
/** Only real names count. Data that is missing or of the wrong kind names nothing, and never throws. */
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const named = (targets: unknown): string[] => (Array.isArray(targets) ? [...new Set(targets.map(text).filter(Boolean))] : []);
const review = (reason: string): VerdictAnswer => ({ verdict: "needs-review", reason });

/** One verdict and its reason. "Needs review" wins over everything that is doubtful, so a finding is never closed silently. */
export function verdictOf(row: VerdictInput): VerdictAnswer {
  const targets = named(row.shownOn);
  const safe = text(row.safeBecause);
  if (row.answered !== true) return review("The check did not answer, so nothing is closed.");
  if (text(row.doubt)) return review(text(row.doubt));
  if (safe && targets.length) return review(`Two answers differ: it is shown on ${namesText(targets)}, and also: ${safe}`);
  if (safe) return { verdict: "not-actionable", reason: safe };
  if (!targets.length) return review("No check shows it on a named target, and none shows that it is safe.");
  if (row.hasFix === false) return review(`Shown on ${namesText(targets)}, and no fixed version is known.`);
  return { verdict: "confirmed", reason: `A scanner or a read-back shows it on ${namesText(targets)}.` };
}

export type Question = "impact" | "likelihood" | "protection" | "recoverability" | "confidence";
export interface CardLine { question: Question; label: string; answer: string }
export const NOT_KNOWN = "not known";

export interface CardInput {
  /** True only when the check that would show the finding answered, as for the verdict. */
  answered: boolean;
  /** The rating of the notice or the scanner; any word that is not a rating means not known. */
  severity?: string;
  intel: CveIntel[];
  /** Does the fix need a restart? Absent means not known. */
  restart?: boolean;
  shownOn: string[];
  /** When the check that shows it answered (ISO time). */
  readAt?: string;
}

const likelihood = (intel: unknown): string => {
  const list = Array.isArray(intel) ? (intel as CveIntel[]).filter((i) => i?.kev && i?.epss) : [];
  return list.some((i) => i.kev.state !== "not-read" || i.epss.state !== "not-read") ? `${intelSummary(list)}.` : NOT_KNOWN;
};

const confidence = (answered: boolean, shownOn: string[], readAt?: string): string => {
  // An earlier list of targets is no claim about a check that did not answer.
  const n = answered === true ? named(shownOn).length : 0;
  if (!n) return NOT_KNOWN;
  // The day in Singapore time, as the pages write the time of a scan.
  const at = Date.parse(readAt ?? "");
  const when = Number.isNaN(at) ? `time of the read ${NOT_KNOWN}` : `read ${dayText(new Date(at + 8 * 3600_000).toISOString())} (SGT)`;
  return `Shown on ${plural(n, "target")}, ${when}. Affected version not confirmed, and the fix is not tried.`;
};

/** Always the five questions, in the order of SECURITY.md. An answer that no held data gives says "not known". */
export function scoreCard(row: CardInput): CardLine[] {
  const severity = text(row.severity);
  const rated = KNOWN_RATING.test(severity);
  return [
    { question: "impact", label: "Impact", answer: rated ? `Rated ${severity.toLowerCase()} by its source. What can happen here is ${NOT_KNOWN}.` : NOT_KNOWN },
    { question: "likelihood", label: "Likelihood", answer: likelihood(row.intel) },
    // Firewalls and network rules are not read, so nothing here can say that something blocks it.
    { question: "protection", label: "Protection", answer: NOT_KNOWN },
    {
      question: "recoverability", label: "Recoverability",
      answer: row.restart === true ? "The fix needs a restart. A restart fix is not rolled back automatically." : row.restart === false ? `No restart needed. Whether it can be rolled back is ${NOT_KNOWN}.` : NOT_KNOWN,
    },
    { question: "confidence", label: "Confidence", answer: confidence(row.answered, row.shownOn, row.readAt) },
  ];
}

/** The three things one row shows, and the identity its owner is kept under. */
export interface RowReview extends VerdictAnswer { key: string; label: string; card: CardLine[] }
/** A short number for a long name (FNV-1a), so two long names that start alike stay two keys. Not a secret and not a proof. */
const shortHash = (s: string): string => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5).toString(16);

/** A row's identity: its kind and its name. A character that a key may not hold is written as its number between plus signs (a plus sign too), so two versions stay two keys. */
export const reviewKey = (kind: "patch" | "fix" | "watch" | "person", name: string): string => {
  const key = `${kind}:${name.replace(/[^A-Za-z0-9._:@/-]/g, (c) => `+${c.charCodeAt(0).toString(16)}+`)}`;
  return key.length <= 200 ? key : `${key.slice(0, 190)}.${shortHash(name)}`;
};
export const reviewOf = (key: string, label: string, row: VerdictInput & CardInput): RowReview => ({ key, label: label.slice(0, 120), ...verdictOf(row), card: scoreCard(row) });
