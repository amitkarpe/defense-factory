// Where the Audit lines come from. LIVE: the console's own database, which follows the lab's log (M3 slice 3).
// The bridge writes the log; this module only reads it. MOCK: generated lines (mock.ts), through the same fold.
import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { labDataDir, labFor, type LabTable } from '../../../../app/src/core/labname.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { Reader } from '../../kernel/db.ts';
import { storedLog, storedRev } from './ledger.ts';

/** The lines that the pages read. */
export interface Source {
  /** Names one state of the lines. It is asked on every request, so it is cheap. */
  rev(read: Reader): string;
  /** The lines, as the fold gives them: newest first. */
  entries(read: Reader): LedgerEntry[];
}

/** LIVE: the lines in the console's database. They are read again only when an import changed them. */
export function storedSource(): Source {
  let kept = { rev: '', entries: [] as LedgerEntry[] };
  return {
    rev: (read) => String(storedRev(read)),
    entries: (read) => {
      const rev = String(storedRev(read));
      if (kept.rev !== rev) kept = { rev, entries: storedLog(read) };
      return kept.entries;
    },
  };
}

/** A log file on disk: the importer and the command line read it. */
export interface LogFile {
  /** Names one state of the file. Cheap: it reads no line. */
  rev(): string;
  /** The text of the file. */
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
export function fileSource(path: string): LogFile {
  return {
    rev: () => {
      try {
        const s = statSync(path);
        // The log only grows, so its size moves with every line. The file's number and the time of its last
        // write catch a file that was put in its place. The right to read is its own check: some filesystems
        // do not move the state time when that right is taken away, so a follow that cannot read must not
        // look like the last good one.
        accessSync(path, constants.R_OK);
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
