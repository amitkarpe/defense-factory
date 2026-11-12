// Fleet settings (Goal 33, Issue #171): how many servers a fix touches at once. Kept as lines of the log ("fleet-setting"), so every change shows who and when,
// and the newest line is the setting. Pure: no network, no file system.
import { BATCH_SIZE } from "./batches.ts";
import type { LedgerEntry } from "./ledger.ts";

/** The batch sizes a manager can choose. 1 is one server at a time; more than 4 would put too much of a fleet at risk at once. */
export const BATCH_SIZES = [1, 2, 3, 4] as const;

export interface FleetSettings { batchSize: number }
export const DEFAULT_FLEET: FleetSettings = { batchSize: BATCH_SIZE };

/** On a "fleet-setting" line: the new value. */
export interface FleetNote { batchSize?: number }

const validSize = (n: unknown): n is number => typeof n === "number" && (BATCH_SIZES as readonly number[]).includes(n);

/** The setting now: the newest "fleet-setting" line of this mode that holds a valid batch size. `entries` is newest first, as the log is read. */
export function fleetSettings(entries: LedgerEntry[], mode: LedgerEntry["mode"]): FleetSettings {
  const line = entries.find((e) => e.kind === "fleet-setting" && e.mode === mode && !e.imported && validSize(e.fleet?.batchSize));
  return { batchSize: line?.fleet?.batchSize ?? DEFAULT_FLEET.batchSize };
}

/** Why a requested batch size is refused, or "". */
export function batchSizeProblem(size: unknown): string {
  return validSize(size) ? "" : `The batch size must be ${BATCH_SIZES.join(", ")}.`;
}

/** The words of the log line for a change. */
export function batchSizeText(size: number, was: number): string {
  return `Batch size ${size} (was ${was}). A fix goes to the first server alone, then ${size === 1 ? "one server" : `${size} servers`} at a time, with a health check after each batch.`;
}
