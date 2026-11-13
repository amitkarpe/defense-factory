// What other modules may use of the Audit module: the log, as the same source that Audit reads.
import { mockSource } from './mock.ts';
import { storedSource, type Source } from './source.ts';

export type { Source };
export { compareLog, followLog, importLog } from './ledger.ts';
export { fileSource, logFile } from './source.ts';

/** LIVE: the lines in the console's database, which follows the lab's log (M3 slice 3). MOCK: the generated lines. */
export const logSource = (mode: 'MOCK' | 'LIVE'): Source => (mode === 'LIVE' ? storedSource() : mockSource());
