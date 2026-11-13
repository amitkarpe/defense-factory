// M3 slice 2: the lab's log in the console's own database. The import reads the log and never writes it.
// It is repeat-safe: a line's id is its key, so a second import of the same log adds and changes nothing.
// The rows keep the fold's order: newest first, and lines with the same time in the order of the file.
import { foldLog, type LedgerEntry } from '../../../../app/src/core/ledger.ts';
import type { Reader, Tx } from '../../kernel/db.ts';

export const LEDGER_SQL = `CREATE TABLE audit_ledger (
  seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL, entry TEXT NOT NULL
) STRICT;
CREATE INDEX audit_ledger_at ON audit_ledger (at DESC, seq);`;

export interface Imported {
  /** Lines that were not in the database. */
  added: number;
  /** Lines that a later change in the log (a patch) made different. */
  changed: number;
  /** Lines in the database after the import. */
  total: number;
}

/**
 * Takes the text of the log into the database, in one transaction. The fold's order is newest first, with ties in
 * the order of the file; a new line goes in after every line before it, so `seq` keeps the file's order of ties.
 */
export function importLog(tx: Tx, text: string): Imported {
  const entries = foldLog(text);
  let added = 0;
  let changed = 0;
  // Oldest first, and a tie in reverse, so that the rows are added in the order of the file.
  for (let i = entries.length - 1; i >= 0;) {
    let j = i;
    while (j > 0 && entries[j - 1].at === entries[i].at) j -= 1;
    for (let k = j; k <= i; k += 1) {
      const entry = entries[k];
      const json = JSON.stringify(entry);
      const was = tx.get<{ entry: string }>('SELECT entry FROM audit_ledger WHERE id = ?', entry.id);
      if (!was) {
        tx.run('INSERT INTO audit_ledger (id, at, entry) VALUES (?, ?, ?)', entry.id, entry.at, json);
        added += 1;
      } else if (was.entry !== json) {
        tx.run('UPDATE audit_ledger SET at = ?, entry = ? WHERE id = ?', entry.at, json, entry.id);
        changed += 1;
      }
    }
    i = j - 1;
  }
  const total = tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM audit_ledger')?.n ?? 0;
  return { added, changed, total };
}

/** The lines in the database, as the fold gives them: newest first. */
export const storedLog = (read: Reader): LedgerEntry[] =>
  read
    .all<{ entry: string }>('SELECT entry FROM audit_ledger ORDER BY at DESC, seq')
    .map((row) => JSON.parse(row.entry) as LedgerEntry);

/** The differences between the database and the log: none when the totals, the order and every line agree. */
export function compareLog(read: Reader, text: string): string[] {
  const want = foldLog(text);
  const have = storedLog(read);
  if (have.length !== want.length)
    return [`The database has ${have.length} lines; the log has ${want.length}.`];
  const first = have.findIndex((entry, i) => JSON.stringify(entry) !== JSON.stringify(want[i]));
  return first < 0
    ? []
    : [
        `Line ${first + 1}, newest first, differs: ${have[first].id} in the database, ${want[first].id} in the log.`,
      ];
}
