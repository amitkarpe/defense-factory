// The console's own audit lines: table `events`, append-only (docs/foundation/M1.md, section 4.1).
// A line is written in the caller's transaction, so a change and its line are stored together or not at all.
// What this does not do: a person or a program with the file can remove the triggers. M1 does not detect that.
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
  const seq = tx.get<{ next: number }>('SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM events')!.next;
  tx.run(
    'INSERT INTO events (seq, at, actor, role, action, target, command, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    seq,
    line.at,
    line.actor.name,
    line.actor.role,
    line.action,
    line.target,
    line.command ?? null,
    JSON.stringify(line.detail),
  );
  return seq;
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
  return problems;
}
