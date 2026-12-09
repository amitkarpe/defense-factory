// A person's answer to a "Needs review" line (Goal S, #606): a reason from a short list, one sentence and an end date.
// The same product and CVE number later show that answer, who gave it and when. Pure and browser-safe.
// It is a person's word. It is never "safe": no verdict changes, nothing closes, and only a person records or confirms one.
import { dayText } from "./intel.ts";
import type { LedgerEntry } from "./ledger.ts";

export const ANSWER_MARK = "A person's answer";
export const ANSWER_REASONS = {
  "not-used": "The affected part is not used here",
  "vendor": "The vendor or provider fixes it",
  "planned": "A fix is planned",
  "other-way": "It is handled another way",
  "waiting": "We wait for a fix",
} as const;
export type AnswerReason = keyof typeof ANSWER_REASONS;
export const ANSWER_DEFAULT_DAYS = 30;
export const ANSWER_MAX_DAYS = 90;
export const ANSWER_SENTENCE_MAX = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a person sends. `label` is the row in words, so a later reader sees what the answer was given for. */
export interface AnswerRecord {
  product: string; cves: string[]; label: string; reason: AnswerReason; sentence: string; days: number;
  /** The servers the row was about. Empty: no server named it (a product of the register). */
  on: string[];
  /** The answer that this one confirms. */
  confirms?: string;
}
/** What a "review-answer" log line keeps. */
export interface AnswerNote extends Omit<AnswerRecord, "days"> { id: string; until: string }
export interface AnswerFact extends AnswerNote {
  who: string; at: string;
  /** The line was a test, not a person's. */
  test?: true;
}

const CVE = /^CVE-\d{4}-\d{4,7}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const ID = /^[a-f0-9]{32}$/;
const word = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= max && !CONTROL.test(s) ? s : null;
};

/** The answer a person sent, checked. A wrong one gets one plain sentence. */
export function parseAnswer(raw: unknown): { ok: true; value: AnswerRecord } | { ok: false; message: string } {
  const f = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const no = (message: string) => ({ ok: false as const, message });
  const product = word(f.product, 120), label = word(f.label, 120);
  if (!product || !label) return no("Name the row.");
  const cves = Array.isArray(f.cves) ? [...new Set(f.cves.map((c) => (typeof c === "string" ? c.trim().toUpperCase() : "")))] : [];
  if (!cves.length || cves.length > 100 || !cves.every((c) => CVE.test(c))) return no("An answer names 1 to 100 CVE numbers.");
  if (typeof f.reason !== "string" || !Object.hasOwn(ANSWER_REASONS, f.reason)) return no("Pick a reason from the list.");
  const sentence = word(f.sentence, ANSWER_SENTENCE_MAX);
  if (!sentence) return no(`Write one sentence (up to ${ANSWER_SENTENCE_MAX} characters).`);
  const days = f.days === undefined ? ANSWER_DEFAULT_DAYS : f.days;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > ANSWER_MAX_DAYS) return no(`The days are 1 to ${ANSWER_MAX_DAYS}.`);
  const raws = f.on === undefined ? [] : f.on;
  const on = Array.isArray(raws) ? raws.map((s) => word(s, 100)) : [null];
  if (on.length > 200 || on.some((s) => s === null)) return no("Name the row.");
  if (f.confirms !== undefined && !(typeof f.confirms === "string" && ID.test(f.confirms))) return no("Name the answer to confirm.");
  return { ok: true, value: { product, cves, label, on: [...new Set(on as string[])], reason: f.reason as AnswerReason, sentence, days, ...(f.confirms ? { confirms: f.confirms as string } : {}) } };
}

export const noteOfAnswer = (r: AnswerRecord, id: string, now: Date): AnswerNote => {
  const { days, ...kept } = r;
  return { ...kept, id, until: new Date(now.getTime() + days * DAY_MS).toISOString() };
};

export const answerEnded = (a: { until: string }, now: Date): boolean => !(Date.parse(a.until) > now.getTime());

const sameProduct = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The answers a log holds, newest first. `mode`: sample lines say nothing about a lab. */
export function answersIn(entries: readonly LedgerEntry[], mode: "LAB" | "MOCK" = "LAB"): AnswerFact[] {
  const out: AnswerFact[] = [];
  for (const e of entries) {
    if (e.mode !== mode || e.kind !== "review-answer" || !e.review) continue;
    out.push({ ...e.review, who: e.who, at: e.at, ...(e.approval === "TEST" ? { test: true as const } : {}) });
  }
  return out.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
}

/** Was the answer given for this row's servers? A row that names a server is covered only by an answer that named it. */
export const sameServers = (answer: { on?: readonly string[] }, row: { on?: readonly string[] }): boolean => {
  const given = answer.on ?? [], now = row.on ?? [];
  return !now.length === !given.length && now.every((s) => given.includes(s));
};

export const CONFIRM_GONE = "That answer is not here. Read the row again.";
export const CONFIRM_ENDED = "That answer has ended. Write a new one.";
export const CONFIRM_DIFFERS = "A confirm repeats the answer as it is, for the CVE numbers and servers that it names. Write a new answer instead.";
export const CONFIRM_TEST = "That was a test answer, not a person's. Write your own.";
/** A confirm repeats a standing answer: the same product, reason and sentence, and no CVE number or server that nobody answered.
 * `test`: this session is a test, so it may repeat a test answer. "" means it may. */
export function confirmProblem(r: AnswerRecord, all: readonly AnswerFact[], now: Date, test = false): string {
  if (!r.confirms) return "";
  const first = all.find((a) => a.id === r.confirms);
  if (!first) return CONFIRM_GONE;
  if (answerEnded(first, now)) return CONFIRM_ENDED;
  if (first.test && !test) return CONFIRM_TEST;
  const same = sameProduct(first.product, r.product) && first.reason === r.reason && first.sentence === r.sentence && r.cves.every((c) => first.cves.includes(c)) && sameServers(first, r);
  return same ? "" : CONFIRM_DIFFERS;
}

export interface Answered {
  answer: AnswerFact;
  /** The CVE numbers of the row that the answer names, and those that it does not. */
  covered: string[]; missing: string[];
}
/** The answer to show for a row: of this product and one of its CVE numbers. One that stands comes before one that ended,
 * then one for the row's servers, then the newest. A row with no CVE number has none. */
export function answerFor(all: readonly AnswerFact[], row: { product: string; cves: readonly string[]; on?: readonly string[] }, now = new Date()): Answered | null {
  const asked = [...new Set(row.cves.map((c) => c.toUpperCase()))];
  const rank = (a: AnswerFact) => (answerEnded(a, now) ? 2 : 0) + (sameServers(a, row) ? 0 : 1);
  const found = all
    .filter((a) => sameProduct(a.product, row.product) && asked.some((c) => a.cves.includes(c)))
    .sort((a, b) => rank(a) - rank(b) || (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))[0];
  if (!found) return null;
  return { answer: found, covered: asked.filter((c) => found.cves.includes(c)), missing: asked.filter((c) => !found.cves.includes(c)) };
}

export const reasonWords = (reason: string): string => (Object.hasOwn(ANSWER_REASONS, reason) ? ANSWER_REASONS[reason as AnswerReason] : "reason not known");

/** The Singapore day of a time; a time that cannot be read is shown as it is. */
export const answerDay = (iso: string): string => {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? iso : dayText(new Date(at + 8 * 3600_000).toISOString());
};

/** One earlier answer in plain lines. */
export function answerWords(a: Answered, now: Date): string[] {
  const { answer } = a;
  const names = a.missing.length > 3 ? `${a.missing.slice(0, 3).join(", ")} and ${a.missing.length - 3} more` : a.missing.join(", ");
  return [
    `${ANSWER_MARK}: ${reasonWords(answer.reason)}. ${answer.sentence}`.trim(),
    `${answer.who}, ${answerDay(answer.at)}, for ${answer.label}.${answer.test ? " A test answer, not a person's." : ""}${answer.confirms ? " It confirmed an earlier answer." : ""}`,
    answerEnded(answer, now) ? `It ended on ${answerDay(answer.until)}. Look at the row again.` : `It stands until ${answerDay(answer.until)}.`,
    ...(a.missing.length ? [`It does not name ${names}.`] : []),
  ];
}
