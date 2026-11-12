// Fleet settings (Goal 33, Issue #171): how many servers a fix touches at once. Kept as lines of the log ("fleet-setting"), so every change shows who and when,
// and the newest line is the setting. Pure: no network, no file system.
import { BATCH_SIZE } from "./batches.ts";
import type { LedgerEntry } from "./ledger.ts";

/** The batch sizes a manager can choose. 1 is one server at a time; more than 4 would put too much of a fleet at risk at once. */
export const BATCH_SIZES = [1, 2, 3, 4] as const;

/** The hours of the day (Singapore time, 0 to 23) in which a fix that restarts a server may start: from `start` up to, not including, `end`. It may cross midnight (22 to 4). */
export interface RestartWindow { start: number; end: number }
export interface FleetSettings { batchSize: number; /** null: no window, a restart fix may start at any time (as before Goal 33). */ window: RestartWindow | null }
export const DEFAULT_FLEET: FleetSettings = { batchSize: BATCH_SIZE, window: null };

/** On a "fleet-setting" line: the new value of what changed (a line that changes only the window has no batchSize, and the other way round). `window: null` clears the window. */
export interface FleetNote { batchSize?: number; window?: RestartWindow | null }

const validSize = (n: unknown): n is number => typeof n === "number" && (BATCH_SIZES as readonly number[]).includes(n);

const validHour = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 23;
const validWindow = (w: unknown): w is RestartWindow => !!w && typeof w === "object" && validHour((w as RestartWindow).start) && validHour((w as RestartWindow).end) && (w as RestartWindow).start !== (w as RestartWindow).end;

/** The setting now: for each part, the newest "fleet-setting" line of this mode that sets it. `entries` is newest first, as the log is read. */
export function fleetSettings(entries: LedgerEntry[], mode: LedgerEntry["mode"]): FleetSettings {
  const lines = entries.filter((e) => e.kind === "fleet-setting" && e.mode === mode && !e.imported && e.fleet);
  const size = lines.find((e) => validSize(e.fleet?.batchSize));
  const win = lines.find((e) => e.fleet?.window === null || validWindow(e.fleet?.window));
  return { batchSize: size?.fleet?.batchSize ?? DEFAULT_FLEET.batchSize, window: win?.fleet?.window ?? null };
}

/** Why a requested batch size is refused, or "". */
export function batchSizeProblem(size: unknown): string {
  return validSize(size) ? "" : `The batch size must be ${BATCH_SIZES.join(", ")}.`;
}

/** The words of the log line for a change. */
export function batchSizeText(size: number, was: number): string {
  return `Batch size ${size} (was ${was}). A fix goes to the first server alone, then ${size === 1 ? "one server" : `${size} servers`} at a time, with a health check after each batch.`;
}

/** Why a requested window is refused, or "". `null` (no window) is fine. */
export function windowProblem(w: unknown): string {
  return w === null || validWindow(w) ? "" : "The window is two different hours, each 0 to 23 (Singapore time), for example 2 and 5.";
}

export const hh = (n: number): string => `${String(n).padStart(2, "0")}:00`;
/** The window in words, for the page and the log. */
export const windowText = (w: RestartWindow | null): string => (w ? `${hh(w.start)} to ${hh(w.end)} Singapore time` : "no window: a restart may start at any time");

/** The hour in Singapore (UTC+8, no daylight saving) of a moment. */
export const sgtHour = (now: Date): number => (now.getUTCHours() + 8) % 24;

/** Is this moment inside the window? With no window it always is. */
export function windowOpen(w: RestartWindow | null, now: Date): boolean {
  if (!w) return true;
  const h = sgtHour(now);
  return w.start < w.end ? h >= w.start && h < w.end : h >= w.start || h < w.end;
}

/** The first words of the refusal: the page knows this text and then offers a manager to start the fix anyway, with a reason. */
export const WINDOW_CLOSED = "This fix restarts a server, and the restart window is closed.";

/** The refusal for a fix that restarts a server outside the window, or "". A fix with no restart never waits for the window. */
export function restartGate(w: RestartWindow | null, needsRestart: boolean, now: Date): string {
  if (!needsRestart || windowOpen(w, now)) return "";
  return `${WINDOW_CLOSED} The window is ${windowText(w)}; it opens at ${hh(w!.start)}. A manager can start it now with a reason.`;
}

/** What the restart window says about one start. `ok`: go on; `override`: go on, and this start is outside the window (a line of the log must say who and why); otherwise refused with a status and a text. */
export type WindowDecision = { kind: "ok" } | { kind: "override"; window: RestartWindow | null } | { kind: "refuse"; status: number; text: string };

/**
 * The one decision of the window, asked twice by the bridge (first as a fast refusal, then right before the start). `read` gives the log lines and
 * throws when the log cannot be read: that is a refusal (fail closed), never "no window". Pure: the caller writes the override line.
 */
export function windowDecision(read: () => LedgerEntry[], needsRestart: boolean, now: Date, reason: string, mayOverride: boolean): WindowDecision {
  if (!needsRestart) return { kind: "ok" };
  let entries: LedgerEntry[];
  try { entries = read(); } catch { return { kind: "refuse", status: 409, text: "This fix restarts a server, and the restart window cannot be read now (the log is not readable). Nothing was started." }; }
  const w = fleetSettings(entries, "LAB").window;
  const refusal = restartGate(w, true, now);
  if (!refusal) return { kind: "ok" };
  if (!reason) return { kind: "refuse", status: 409, text: refusal };
  if (!mayOverride) return { kind: "refuse", status: 403, text: `Only a manager can start a restart outside the window. ${refusal}` };
  return { kind: "override", window: w };
}
