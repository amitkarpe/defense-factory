// What other modules may use of the Audit module: the log, as the same source that Audit reads.
import { mockSource } from './mock.ts';
import { fileSource, logFile, type Source } from './source.ts';

export type { Source };
export { compareLog, importLog } from './ledger.ts';

/** LIVE: the lab's log on this Mac, read-only (DF_LEDGER_FILE, DF_LAB_NAME). MOCK: the generated lines. */
export const logSource = (
  mode: 'MOCK' | 'LIVE',
  env: Record<string, string | undefined> = process.env,
): Source => (mode === 'LIVE' ? fileSource(logFile(env)) : mockSource());
