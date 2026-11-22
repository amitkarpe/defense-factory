// A deferral (Goal I, Issue #556): a person's recorded decision to wait on one row whose call is "Defer for now", for a
// time, with a reason. Pure: the rules are here, so the bridge, the console and the tests use the same ones.
// It is NOT "safe": the finding stays open, it does not satisfy the 72-hour reply or the 7-day close clock, and the AI path never records one.
import { CALL_WORDS, callFor, type CallInput } from "./call.ts";
import { CVE_ID, readIntelList, type CveIntel } from "./intel.ts";

export const DEFER_DEFAULT_DAYS = 7;
export const DEFER_MAX_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What the call was made on, kept so a later reading can tell what changed. */
export type DeferralEvidence = Pick<CallInput, "affected" | "severity" | "hasFix" | "intel">;

/** What a person sends to record a deferral. */
export interface DeferralRecord { key: string; label: string; reason: string; days: number; evidence: DeferralEvidence }
/** The note a ledger line carries ("deferred" and "deferral-ended"). */
export interface DeferralNote { id: string; key: string; label: string; reason: string; until: string; evidence?: DeferralEvidence; /** On "deferral-ended": why. */ endNote?: string }

/** The stable identity of a row: a word, a colon, then letters, digits and . _ : @ / + - (at most 200). */
const KEY = /^[a-z]{3,12}:[A-Za-z0-9._:@/+-]{1,200}$/;
const CONTROL = /[\u0000-\u001f]/;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const word = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.trim() : "";
  return s && s.length <= max && !CONTROL.test(s) ? s : null;
};

/**
 * Intel rows from a person's request are untrusted. Each row goes through the same reader the pages use, and a row that it
 * would change (an unknown state, a score outside 0..1, a bad day, a repeated CVE) refuses the whole record: a malformed
 * row must never reach the call rule, where an unknown state would look like "no exploit evidence" (Codex P1 on #557).
 */
const flat = (x: unknown): string => (x && typeof x === "object" ? JSON.stringify(x, Object.keys(x).sort()) : String(x));
const realDay = (d: unknown): boolean => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
};

function strictIntel(raw: unknown): CveIntel[] | null {
  if (!Array.isArray(raw) || raw.length > 500) return null;
  const read = readIntelList(raw);
  if (read.size !== raw.length) return null;
  const out: CveIntel[] = [];
  for (const row of raw as { cve?: unknown; kev?: unknown; epss?: unknown }[]) {
    const cve = typeof row?.cve === "string" ? row.cve.trim().toUpperCase() : "";
    const got = CVE_ID.test(cve) ? read.get(cve) : undefined;
    // The whole row must be the row the reader makes (nothing dropped, changed or added), and its days must be real days.
    if (!got || Object.keys(row).sort().join() !== "cve,epss,kev" || flat(got.kev) !== flat(row.kev) || flat(got.epss) !== flat(row.epss)) return null;
    if ((got.kev.state === "listed" && !realDay(got.kev.since)) || (got.epss.state === "scored" && !realDay(got.epss.date))) return null;
    out.push(got);
  }
  return out;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

/** The record a person sent, checked. A wrong one gets one plain sentence. The days default to 7 and stop at 30. */
export function parseRecord(raw: unknown): Parsed<DeferralRecord> {
  if (!isObject(raw)) return { ok: false, message: "Give the row, a reason and the days." };
  const days = raw.days === undefined ? DEFER_DEFAULT_DAYS : raw.days;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > DEFER_MAX_DAYS) return { ok: false, message: `The days are 1 to ${DEFER_MAX_DAYS}.` };
  const key = word(raw.key, 210);
  if (!key || !KEY.test(key)) return { ok: false, message: "Name the row." };
  const label = word(raw.label, 120);
  if (!label) return { ok: false, message: "Name the row in words." };
  const reason = word(raw.reason, 300);
  if (!reason) return { ok: false, message: "Give a reason (up to 300 characters)." };
  const e = raw.evidence;
  const evidenceMessage = "Send the evidence the call was made on.";
  if (!isObject(e) || (e.affected !== "yes" && e.affected !== "no" && e.affected !== "unknown") || !Array.isArray(e.intel) || e.intel.length > 500) return { ok: false, message: evidenceMessage };
  // A field that is present but of the wrong kind is refused, never dropped: "hasFix":"false" dropped would read as "a fix exists" (Codex P1 on #557).
  if ((e.severity !== undefined && typeof e.severity !== "string") || (e.hasFix !== undefined && typeof e.hasFix !== "boolean")) return { ok: false, message: evidenceMessage };
  const intel = strictIntel(e.intel);
  if (!intel) return { ok: false, message: evidenceMessage };
  const evidence: DeferralEvidence = {
    affected: e.affected,
    ...(typeof e.severity === "string" ? { severity: e.severity.slice(0, 40) } : {}),
    ...(typeof e.hasFix === "boolean" ? { hasFix: e.hasFix } : {}),
    intel,
  };
  // The call is made again here, from the evidence the person saw. A shape that breaks it is a wrong record, not a crash.
  try { callFor({ ...evidence }); } catch { return { ok: false, message: evidenceMessage }; }
  return { ok: true, value: { key, label, reason, days, evidence } };
}

/** Only a row whose call is "Defer for now" can be deferred. It stops a mistake; the person who records it is the one who decides. */
export const NOT_DEFER = 'Only a row whose call is "Defer for now" can be deferred. Read the row again.';
export const deferrable = (evidence: DeferralEvidence): boolean => callFor({ ...evidence })?.call === "defer";

/** When a deferral recorded at `at` for `days` stops standing (ISO, UTC). */
export const untilOf = (at: Date, days: number): string => new Date(at.getTime() + days * DAY_MS).toISOString();

/** What the bridge answers, and what the console keeps: one deferral, as it was recorded. */
export interface DeferralFact extends DeferralNote { who: string; at: string }

type Line = { kind: string; deferral?: DeferralNote; who: string; at: string };

/** The deferrals that stand in a log: a "deferred" line with no "deferral-ended" line for the same id after it. Newest last. */
export function standingIn(log: readonly Line[]): DeferralFact[] {
  const ended = new Set(log.filter((e) => e.kind === "deferral-ended" && e.deferral).map((e) => e.deferral!.id));
  return log.filter((e) => e.kind === "deferred" && e.deferral && !ended.has(e.deferral.id)).map((e) => ({ ...e.deferral!, who: e.who, at: e.at }));
}

/** The "deferral-ended" fact for one deferral id, if the log has it (newest first). A console that lost the answer is given it again. */
export function endedIn(log: readonly Line[], id: string): DeferralFact | undefined {
  const e = [...log].reverse().find((l) => l.kind === "deferral-ended" && l.deferral?.id === id);
  return e?.deferral ? { ...e.deferral, who: e.who, at: e.at } : undefined;
}

export const ALREADY = "This row is already deferred. End that deferral first.";
export const NO_DEFERRAL = "This deferral is not here. Refresh the page.";
export const ENDED_ALREADY = "This deferral has ended already.";

/** Goal I M2: is a deferral still standing? It reopens by itself when its day passes or the evidence it was made on changes. */
export type DeferralState = { state: "standing" } | { state: "reopened"; why: "expired" | "changed"; words: string };

/** What the call was made on, in a form that two readings can be compared by: the facts, not the daily EPSS number. */
const fingerprint = (e: DeferralEvidence): string => JSON.stringify([e.affected, (e.severity ?? "").trim().toLowerCase(), e.hasFix ?? true,
  e.intel.map((i) => i.cve).sort(), e.intel.filter((i) => i.kev.state === "listed").map((i) => i.cve).sort()]);

/**
 * `now` against the day, then `current` (the evidence the row has now, when it was read again) against the evidence at the time.
 * Reopened is a reading, not a record: the log gets a line only when a person acts. The call rule is not changed by it.
 * A row not read again (current absent) cannot show a change, so only the day reopens it.
 */
export function deferralState(d: { until: string; evidence: DeferralEvidence }, now: Date, current?: DeferralEvidence | null): DeferralState {
  const until = Date.parse(d.until);
  if (Number.isNaN(until) || now.getTime() >= until) return { state: "reopened", why: "expired", words: `Reopened: the wait ended on ${d.until.slice(0, 10)}. Look at the row again.` };
  if (!current) return { state: "standing" };
  let answer: ReturnType<typeof callFor>;
  try { answer = callFor({ ...current }); } catch { return { state: "reopened", why: "changed", words: "Reopened: the evidence could not be read again. Look at the row." }; }
  if (answer?.call !== "defer") return { state: "reopened", why: "changed", words: `Reopened: the evidence changed. ${answer ? `The call is now "${CALL_WORDS[answer.call]}".` : "The row is no longer affected."}` };
  if (fingerprint(current) !== fingerprint(d.evidence)) return { state: "reopened", why: "changed", words: "Reopened: the evidence changed (the rating, the fix, or the CVE list). Look at the row again." };
  return { state: "standing" };
}
