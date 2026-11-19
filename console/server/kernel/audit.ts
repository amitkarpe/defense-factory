// The console's own audit lines: table `events`, append-only (docs/foundation/M1.md, section 4.1).
// A line is written in the caller's transaction, so a change and its line are stored together or not at all.
// Each line keeps a hash of itself and of the line before (M2, slice 5), so the check finds a line that was changed
// or taken out in the middle. What this does not do: a person with the file can remove the triggers, cut lines off
// the end, or write a whole new chain. Only a copy kept somewhere else finds that.
import { createHash } from 'node:crypto';
import type { Reader, Tx } from './db.ts';

/** The first step of the kernel's migrations. */
export const EVENTS_SQL = `
CREATE TABLE events (
  seq INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  role TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  command TEXT,
  detail TEXT NOT NULL
) STRICT;
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN SELECT RAISE(ABORT, 'events are append-only'); END;
-- INSERT OR REPLACE would take the place of a line without the two triggers above. A new line has the next number only.
CREATE TRIGGER events_in_order BEFORE INSERT ON events
WHEN NEW.seq IS NOT (SELECT COALESCE(MAX(seq), 0) + 1 FROM events)
BEGIN SELECT RAISE(ABORT, 'events are append-only: a new line has the next number'); END;
`;
/** The third step of the kernel's migrations: the hash of each line. Lines made before it have none. */
export const EVENTS_HASH_SQL = `ALTER TABLE events ADD COLUMN hash TEXT;`;
/**
 * The fourth step (#241): where the lines with no hash end. From that number on a line must have a hash, so a line
 * whose hash is taken away does not pass as an old one. A database that has hashed lines already starts at the
 * first of them.
 */
export const EVENTS_HASHED_FROM_SQL = `CREATE TABLE events_hashed_from (seq INTEGER NOT NULL);
INSERT INTO events_hashed_from (seq) SELECT COALESCE(
  (SELECT MIN(seq) FROM events WHERE hash IS NOT NULL),
  (SELECT COALESCE(MAX(seq), 0) + 1 FROM events)
);`;

interface Row {
  seq: number;
  at: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  command: string | null;
  detail: string;
}
/** The hash of one line: the line as it is stored, and the hash of the line before it. */
const hashOf = (before: string, r: Row): string =>
  createHash('sha256')
    .update(JSON.stringify([before, r.seq, r.at, r.actor, r.role, r.action, r.target, r.command, r.detail]))
    .digest('hex');

export const EVENT_TRIGGERS = ['events_no_update', 'events_no_delete', 'events_in_order'] as const;

export interface EventLine {
  at: string;
  /** Who did it. The server's own lines (recovery) name the server. */
  actor: { name: string; role: string };
  action: string;
  target: string;
  /** The command this line belongs to, when there is one. */
  command?: string;
  detail: Record<string, unknown>;
}

/** Adds one line, with the next number. Only a transaction can give the `tx` it needs. */
export function append(tx: Tx, line: EventLine): number {
  const last = tx.get<{ seq: number; hash: string | null }>(
    'SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1',
  );
  const row: Row = {
    seq: (last?.seq ?? 0) + 1,
    at: line.at,
    actor: line.actor.name,
    role: line.actor.role,
    action: line.action,
    target: line.target,
    command: line.command ?? null,
    detail: JSON.stringify(line.detail),
  };
  tx.run(
    'INSERT INTO events (seq, at, actor, role, action, target, command, detail, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    row.seq,
    row.at,
    row.actor,
    row.role,
    row.action,
    row.target,
    row.command,
    row.detail,
    hashOf(last?.hash ?? '', row),
  );
  return row.seq;
}

/** What is wrong with the lines: a number that is missing, or a trigger that is gone. An empty list is the pass. */
export function eventProblems(read: Reader): string[] {
  const problems: string[] = [];
  const { lines, first, last } = read.get<{ lines: number; first: number | null; last: number | null }>(
    'SELECT COUNT(*) AS lines, MIN(seq) AS first, MAX(seq) AS last FROM events',
  )!;
  if (lines > 0 && (first !== 1 || last !== lines)) {
    problems.push(`The audit lines have a gap: ${lines} lines, numbered ${first} to ${last}.`);
  }
  for (const name of EVENT_TRIGGERS) {
    const found = read.get(
      `SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'events' AND name = ?`,
      name,
    );
    if (!found) problems.push(`The trigger ${name} is missing: the audit lines are not append-only.`);
  }
  // The chain: each line's hash is made from the line and the hash before it. The first wrong one is named.
  const from = read.get<{ seq: number }>('SELECT MIN(seq) AS seq FROM events_hashed_from')?.seq ?? 1;
  let before = '';
  // Read in pages of 1000, so a large log is never held in memory whole (#245 item 4).
  for (let after = 0; ;) {
    const page = read.all<Row & { hash: string | null }>(
      'SELECT * FROM events WHERE seq > ? ORDER BY seq LIMIT 1000',
      after,
    );
    for (const r of page) {
      if (r.hash === null && before === '' && r.seq < from) continue; // a line from before the hashes
      if (r.hash !== hashOf(before, r)) {
        problems.push(`The audit line ${r.seq} was changed, or a line before it was taken out.`);
        return problems;
      }
      before = r.hash;
    }
    if (page.length < 1000) return problems;
    after = page[page.length - 1].seq;
  }
}
