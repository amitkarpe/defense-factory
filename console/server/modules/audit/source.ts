// Where the Audit lines come from. LIVE: the lab's log, which the bridge writes and this module only reads.
// MOCK: generated lines (mock.ts). Both are the text of a log file, and both go through the one fold.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { labDataDir, labFor, type LabTable } from '../../../../app/src/core/labname.ts';
import { Refusal } from '../../kernel/auth.ts';

export interface Source {
  /** Names one state of the log. It is asked on every request, so it is cheap. */
  rev(): string;
  /** The text of the log. */
  text(): string;
}

type EnvVars = Record<string, string | undefined>;
const LABS = new URL('../../../../lab/labs.json', import.meta.url);

/** The lab's log, by the bridge's own rule (bridge/ledger.ts): DF_LEDGER_FILE, or the folder of this lab. */
export function logFile(env: EnvVars): string {
  if (env.DF_LEDGER_FILE !== undefined) return env.DF_LEDGER_FILE;
  const table = JSON.parse(readFileSync(LABS, 'utf8')) as LabTable;
  const base = join(homedir(), '.local/share/defense-factory');
  return join(labDataDir(labFor(table, env), table, base), 'ledger.jsonl');
}

const UNREADABLE = 'The audit log could not be read.';
const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';
function unreadable(error: unknown): Refusal {
  // The code only: a path says where the home folder is.
  console.error('Audit: the log could not be read:', (error as NodeJS.ErrnoException).code ?? 'unknown');
  return new Refusal(503, UNREADABLE);
}

/**
 * A log file. One that is not there yet is an empty log, as in the bridge. One that is there and cannot be
 * read is an error: "could not read" is never "nothing there".
 */
export function fileSource(path: string): Source {
  return {
    rev: () => {
      try {
        const s = statSync(path);
        // The log only grows, so its size moves with every line. The file's number and the time of its last
        // write catch a file that was put in its place. The time of its last change of state moves when the
        // right to read it is taken away: then the rows in memory are not served, and the read fails as it must.
        return `${s.ino}.${s.size}.${s.mtimeMs}.${s.ctimeMs}`;
      } catch (error) {
        if (missing(error)) return 'none';
        throw unreadable(error);
      }
    },
    text: () => {
      try {
        return readFileSync(path, 'utf8');
      } catch (error) {
        if (missing(error)) return '';
        throw unreadable(error);
      }
    },
  };
}
