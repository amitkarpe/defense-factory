// The critical path (Goal 8): what counts as critical, and the clock of a critical notice:
// 72 hours to send the reply, 7 days to fix. Pure: no network, no file system. It reads only the log.

import type { Severity } from "./advisory.ts";
import type { LedgerEntry } from "./ledger.ts";
import { replyFor, type NoticeAnswer } from "./notice.ts";
import { plural } from "./plural.ts";

export const REPLY_HOURS = 72;
export const FIX_DAYS = 7;

/**
 * Why a CVE number is critical.
 * "rated": the notice or the scanner rates it critical (a score of 9.0 or more).
 * "exploited": it is on the CISA list of flaws that attackers use (the Known Exploited Vulnerabilities catalog).
 */
export interface CriticalCve { cve: string; why: "rated" | "exploited" | "unknown"; /** The day CISA added it to the list. */ since?: string }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "29 Sep 2025", the same on every computer. */
const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

export function criticalText(c: CriticalCve): string {
  if (c.why === "unknown") return `${c.cve} could not be checked against the CISA list of flaws that attackers use, so it is treated as critical.`;
  return c.why === "exploited" ? `${c.cve} is on the CISA list of flaws that attackers use${c.since ? ` (since ${day(c.since)})` : ""}.` : `${c.cve} is rated critical.`;
}

/**
 * The critical CVE numbers of a drop. `rows`: the rows of the notices and the findings of the scanner, each with its rating.
 * `exploited`: CVE number -> the day CISA listed it. "On the CISA list" is named first: it is the stronger reason.
 */
export function criticalCves(rows: { cve: string; severity: Severity }[], exploited: Map<string, string>, unknown: string[] = []): CriticalCve[] {
  const out = new Map<string, CriticalCve>();
  const notChecked = new Set(unknown);
  for (const r of rows) {
    if (out.get(r.cve)?.why === "exploited") continue;
    const since = exploited.get(r.cve);
    if (since !== undefined) out.set(r.cve, { cve: r.cve, why: "exploited", ...(since ? { since } : {}) });
    else if (r.severity === "critical") out.set(r.cve, { cve: r.cve, why: "rated" });
    else if (notChecked.has(r.cve) && !out.has(r.cve)) out.set(r.cve, { cve: r.cve, why: "unknown" });
  }
  return [...out.values()].sort((a, b) => a.cve.localeCompare(b.cve));
}

/** One sentence for a fix group: why it is critical. "" when it is not. */
export function criticalWhy(cves: string[], critical: CriticalCve[]): string {
  return critical.filter((c) => cves.includes(c.cve)).map(criticalText).join(" ");
}

// ---------- the clock ----------

/** "running": time is left. "overdue": the time is over and it is not done. "met": done in time. "late": done, but after the time. */
export type ClockState = "running" | "overdue" | "met" | "late";
export interface ClockPart { due: string; doneAt?: string; state: ClockState; text: string }
export interface Clock {
  dropId: string; file: string; receivedAt: string;
  /** Why the notice is critical, one sentence for each CVE number. */
  why: string[];
  /** The reply to the team that sent the notice: due 72 hours after it arrived. A person says when it was sent. */
  reply: ClockPart;
  /** The fix: due 7 days after the notice arrived. Done when every row of the notice is closed. */
  fix: ClockPart;
  /** True while the reply or the fix is not done. */
  open: boolean;
  /** Set for a scan answer: which moment the clocks count from, because no sender and no date of first sight exist. */
  from?: string;
}

// ---------- where the clock starts (Goal AA, #617) ----------

/** The most the clock counts back from the day a notice was recorded. A forged early date cannot make everything overdue. */
export const MAX_BACK_DAYS = 30;
/** A mail whose date is later than this past the recording is not believed. Clocks of two computers differ a little. */
const FUTURE_SLACK_MS = 10 * 60_000;

/** The `Date:` line in the head of a mail (the text of a mail starts with its Subject, From and Date lines). An ISO time, or undefined. */
export function mailDateOf(text: string): string | undefined {
  for (const line of text.split("\n").slice(0, 12)) {
    if (!line.trim()) break; // the head ends at the first empty line: a quoted "Date:" in the body is not the mail's date
    const m = /^Date:\s*(.{6,80})$/i.exec(line.trim());
    if (!m) continue;
    const t = Date.parse(m[1]);
    if (!Number.isNaN(t)) return new Date(t).toISOString();
  }
  return undefined;
}

export type ClockStart = NonNullable<NoticeAnswer["start"]>;

/**
 * The moment the clocks count from: the mail's own date, when it is believable (not in the future, at most 30 days before the
 * recording), else the day the notice was recorded here. Never later than the recording. The words say which, so the page can too.
 */
export function startOf(mailDate: string | undefined, recordedAt: string): ClockStart {
  const recorded = Date.parse(recordedAt);
  const mail = mailDate === undefined ? NaN : Date.parse(mailDate);
  if (Number.isNaN(mail)) return { at: recordedAt, from: "recorded", text: "" };
  if (mail > recorded + FUTURE_SLACK_MS) return { at: recordedAt, from: "future", text: `The mail's date (${day(mailDate!)}) is in the future, so the clocks count from the time this notice was recorded here.` };
  const floor = recorded - MAX_BACK_DAYS * 86400_000;
  if (mail < floor) return { at: new Date(floor).toISOString(), from: "capped", text: `Counted from ${MAX_BACK_DAYS} days before it was recorded here: the mail's date (${day(mailDate!)}) is older, and the page counts back at most ${MAX_BACK_DAYS} days.` };
  return { at: new Date(Math.min(mail, recorded)).toISOString(), from: "mail", text: `Counted from the mail's own date, ${day(mailDate!)}.` };
}

/** A scan answer names no day when the scanner first saw a finding, so its clocks count from the record in the log. */
export const SCAN_CLOCK_FROM = "Counted from the time this scan was recorded here. A scan answer gives no day when the finding was first seen.";

/** "2 days 23 hours", "5 hours", "12 minutes". Rounded down, so the page never promises more time than there is. */
export function span(ms: number): string {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${plural(days, "day")} ${plural(hours % 24, "hour")}` : plural(days, "day");
}

function part(receivedAt: number, limitMs: number, doneAt: number | undefined, now: number, done: string): ClockPart {
  const due = receivedAt + limitMs;
  const iso = new Date(due).toISOString();
  if (doneAt !== undefined) {
    const took = doneAt - receivedAt;
    return doneAt <= due ? { due: iso, doneAt: new Date(doneAt).toISOString(), state: "met", text: took < 60_000 ? `${done} at once.` : `${done} after ${span(took)}. In time.` }
      : { due: iso, doneAt: new Date(doneAt).toISOString(), state: "late", text: `${done} after ${span(took)}: ${span(doneAt - due)} late.` };
  }
  return now <= due ? { due: iso, state: "running", text: `${span(due - now)} left` } : { due: iso, state: "overdue", text: `Overdue by ${span(now - due)}` };
}

/** The clock of one notice, read from the log. Null when the notice is not critical (or not in the log). */
export function clockFor(entries: LedgerEntry[], dropId: string, file: string, now = new Date()): Clock | null {
  const drop = entries.find((e) => e.id === dropId);
  const answer = drop?.answers?.find((a) => a.file === file);
  if (!drop || !answer?.critical?.length) return null;
  // Goal AA (#617): from the mail's own date when the bridge kept one; and one clock for each finding: a critical CVE number that an earlier,
  // still open notice already counts from keeps that earlier start, so a later notice or scan never starts a second clock.
  const own = answer.start ? Date.parse(answer.start.at) : Date.parse(drop.at);
  const joined = sharedOpenStart(entries, drop, answer);
  const received = joined && joined.at < own ? joined.at : own;
  const words = joined && joined.at < own ? `Joined the clock of another notice (${joined.file}) that is open for ${joined.cve}: counted from ${day(new Date(joined.at).toISOString())}.` : answer.start?.text ?? "";
  const replied = entries.filter((e) => e.kind === "replied" && e.notice === dropId && e.what === file).map((e) => Date.parse(e.at)).sort((a, b) => a - b)[0];
  const reply = replyFor(entries, dropId, file);
  // The fix is done when every row is closed: at the time of the last decision or fix. With nothing to decide, at once.
  const closedAt = reply?.closed ? Math.max(received, ...reply.lines.map((l) => (l.at ? Date.parse(l.at) : received)).filter((t) => !Number.isNaN(t))) : undefined;
  const replyPart = part(received, REPLY_HOURS * 3600_000, replied, now.getTime(), "Sent");
  const fixPart = part(received, FIX_DAYS * 86400_000, closedAt, now.getTime(), "Closed");
  return { dropId, file, receivedAt: new Date(received).toISOString(), why: answer.critical.map(criticalText), reply: replyPart, fix: fixPart, open: replied === undefined || closedAt === undefined, ...(answer.scan ? { from: SCAN_CLOCK_FROM } : words ? { from: words } : {}) };
}

/**
 * The earliest start of another notice of this lab that has one of this answer's critical CVE numbers and was open while this one was:
 * its fix is not done, or it was done after this notice was recorded (closing the old notice must not move the new one's start).
 * A fix done before this notice was recorded does not count: a new notice about the same number after a fix starts afresh.
 * Every notice of the set takes the earliest start, so a number never has two clocks.
 */
function sharedOpenStart(entries: LedgerEntry[], drop: LedgerEntry, answer: NoticeAnswer): { at: number; file: string; cve: string } | undefined {
  const mine = new Set((answer.critical ?? []).map((c) => c.cve));
  let best: { at: number; file: string; cve: string } | undefined;
  for (const e of entries) {
    if (e.id === drop.id || e.mode !== "LAB" || e.imported) continue;
    for (const a of e.answers ?? []) {
      const shared = (a.critical ?? []).find((c) => mine.has(c.cve));
      if (!shared) continue;
      const reply = replyFor(entries, e.id, a.file);
      if (reply?.closed) {
        const closedAt = Math.max(0, ...reply.lines.map((l) => (l.at ? Date.parse(l.at) : 0)).filter((t) => !Number.isNaN(t)));
        if (closedAt <= Date.parse(drop.at)) continue;
      }
      const at = a.start ? Date.parse(a.start.at) : Date.parse(e.at);
      if (!best || at < best.at) best = { at, file: a.file, cve: shared.cve };
    }
  }
  return best;
}

/** The critical notices of the lab that are still open, the one with the least time left first. */
export function openClocks(entries: LedgerEntry[], now = new Date()): Clock[] {
  const out: Clock[] = [];
  for (const e of entries) {
    if (e.mode !== "LAB" || e.imported) continue;
    for (const a of e.answers ?? []) {
      const clock = a.critical?.length ? clockFor(entries, e.id, a.file, now) : null;
      if (clock?.open) out.push(clock);
    }
  }
  const next = (c: Clock) => Math.min(c.reply.doneAt ? Infinity : Date.parse(c.reply.due), c.fix.doneAt ? Infinity : Date.parse(c.fix.due));
  return out.sort((a, b) => next(a) - next(b));
}
