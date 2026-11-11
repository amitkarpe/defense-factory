// Learned timing (Goal 17): how long the scanner takes to agree after a fix of each type, read from the log.
// The wait for the scanner follows what real fixes on this Mac showed, instead of one fixed rhythm.

import { scannerPause, showSeconds, type LedgerEntry, type Proof } from "./ledger.ts";
import { typeOf, type FixType } from "./earned.ts";

/** The newest fixes that count, at most. Old runs drop out, so the timing follows the scanner as it is now. */
export const TIMING_RUNS = 10;
/** With fewer confirmed fixes than this, nothing is learned yet and the fixed rhythm is used. */
export const TIMING_MIN_RUNS = 3;

export interface Timing { type: FixType; /** How many confirmed fixes it is made from. */ runs: number; /** Seconds from the end of the fix to the scanner's agreement. */ fastest: number; usual: number; slowest: number }

/**
 * The fix type of one finished run, for the scanner's timing. After a restart the scanner looks again by itself,
 * so a run whose fixes include a restart is timed as a restart fix.
 */
export function timingType(proof: Pick<Proof, "results">): FixType {
  return proof.results.some((r) => r.status === "fixed" && typeOf(r) === "package-restart") ? "package-restart" : "package";
}

/** The timing of each fix type, from the newest confirmed fixes in the log. Only lab lines of this Mac count. A type with no confirmed fix is left out. */
export function learnedTiming(entries: LedgerEntry[]): Timing[] {
  const seconds = new Map<FixType, number[]>();
  const runs = entries.filter((e) => e.mode === "LAB" && !e.imported && e.kind === "approved" && e.proof?.scanner?.state === "agrees" && (e.proof.scanner.seconds ?? 0) > 0)
    .sort((a, b) => b.proof!.finishedAt.localeCompare(a.proof!.finishedAt));
  for (const e of runs) {
    const type = timingType(e.proof!);
    const list = seconds.get(type) ?? [];
    if (list.length < TIMING_RUNS) list.push(e.proof!.scanner!.seconds!);
    seconds.set(type, list);
  }
  return [...seconds].map(([type, list]) => {
    const sorted = [...list].sort((a, b) => a - b);
    return { type, runs: sorted.length, fastest: sorted[0], usual: sorted[Math.floor((sorted.length - 1) / 2)], slowest: sorted[sorted.length - 1] };
  });
}

/**
 * How long to wait before the next look at the scanner.
 * With a learned timing: no look before most of the fastest time; then a look every 10 seconds until well after
 * the slowest time; then the slow rhythm. With nothing learned yet: the fixed rhythm (30 seconds at first, then longer).
 */
export function learnedPause(elapsedMs: number, timing: Timing | undefined, capMs = 180_000): number {
  if (!timing || timing.runs < TIMING_MIN_RUNS) return scannerPause(elapsedMs, capMs);
  const first = Math.max(15_000, Math.round(timing.fastest * 600));
  if (elapsedMs < first) return Math.min(first - elapsedMs, capMs);
  // The fast rhythm ends well after the usual time; one late outlier among the runs does not stretch it.
  if (elapsedMs < Math.min(timing.slowest, timing.usual * 3) * 1500) return Math.min(10_000, capMs);
  return scannerPause(elapsedMs, capMs);
}

/** "It usually agrees 97 seconds after a fix of this type (the last 10 fixes: 65 seconds to about 2 minutes)." Empty when nothing is learned yet. */
export function timingText(timing: Timing | undefined): string {
  if (!timing || timing.runs < TIMING_MIN_RUNS) return "";
  return `It usually agrees ${showSeconds(timing.usual)} after a fix of this type (the last ${timing.runs} fixes: ${showSeconds(timing.fastest)} to ${showSeconds(timing.slowest)}).`;
}

/** One line for the fix type's card: the learned timing, or what is still needed to learn it. */
export function timingLine(type: FixType, timings: Timing[]): string {
  const t = timings.find((x) => x.type === type);
  if (!t) return "Scanner timing: no confirmed fix yet.";
  if (t.runs < TIMING_MIN_RUNS) return `Scanner timing: ${t.runs} of ${TIMING_MIN_RUNS} confirmed fixes. Not learned yet.`;
  return `Scanner timing, learned: the scanner usually agrees ${showSeconds(t.usual)} after a fix (the last ${t.runs} fixes: ${showSeconds(t.fastest)} to ${showSeconds(t.slowest)}). The page looks first after ${showSeconds(Math.max(15, t.fastest * 0.6))}, then every 10 seconds.`;
}
