// Commands: repeat-safe, and "unknown" after a restart (docs/foundation/M1.md, sections 4.1 and 4.3).
//   asked -> approved -> started -> done | failed | unknown
// `started` is committed before the provider is called. A command that was `started` when the server stopped
// becomes `unknown` at the next start, and the server never applies it again.
import { createHash, randomUUID } from 'node:crypto';
import { append } from './audit.ts';
import { Refusal, type Actor } from './auth.ts';
import type { Reader, Store, Tx } from './db.ts';
import type { Bridge } from './bridge.ts';
import type { Command, OperationCommand, Provider } from './module.ts';

/** The second step of the kernel's migrations. */
export const COMMANDS_SQL = `
CREATE TABLE commands (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  body_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  seen_rev INTEGER,
  input TEXT NOT NULL,
  asked_by TEXT NOT NULL,
  approved_by TEXT,
  label TEXT CHECK (label IN ('HUMAN', 'TEST')),
  state TEXT NOT NULL CHECK (state IN ('asked', 'approved', 'started', 'done', 'failed', 'unknown')),
  result TEXT,
  seen TEXT,
  asked_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
`;

/** The key of a repeated ask that got an open request back, so the same click again gets that request even after it is decided. */
export const COMMAND_KEYS_SQL = `
CREATE TABLE command_keys (
  key TEXT PRIMARY KEY,
  command_id TEXT NOT NULL
) STRICT;
`;

export type Label = 'HUMAN' | 'TEST';
export type State = 'asked' | 'approved' | 'started' | 'done' | 'failed' | 'unknown';
interface Row {
  id: string;
  key: string;
  body_hash: string;
  action: string;
  target: string;
  seen_rev: number | null;
  input: string;
  asked_by: string;
  approved_by: string | null;
  label: Label | null;
  state: State;
  result: string | null;
  seen: string | null;
  asked_at?: string;
}
/** A command as the page sees it. */
export interface CommandView {
  id: string;
  action: string;
  target: string;
  state: State;
  askedBy: string;
  approvedBy: string | null;
  label: Label | null;
  result: unknown;
  /** What a read-back saw, for a command with an unknown result. */
  seen: unknown;
}
const view = (row: Row): CommandView => ({
  id: row.id,
  action: row.action,
  target: row.target,
  state: row.state,
  askedBy: row.asked_by,
  approvedBy: row.approved_by,
  label: row.label,
  result: row.result === null ? null : JSON.parse(row.result),
  seen: row.seen === null ? null : JSON.parse(row.seen),
});

/** A request as a list shows it: who asked, when, and where it is now. */
export interface RequestView {
  id: string;
  /** The order of asking in this database: a later request has a higher one, even in the same millisecond. */
  seq: number;
  target: string;
  state: State;
  askedBy: string;
  askedAt: string;
  decidedBy: string | null;
  /** What the provider answered (a job id), or the words of its failure. */
  result: unknown;
  /** The input of the command, as the module checked it: for example the limit of a promotion. */
  input: unknown;
}
/** The requests of one action, newest first. A module reads the journal through this, never with its own SQL. */
export const requestsOf = (read: Reader, action: string): RequestView[] =>
  read
    .all<Row & { seq: number }>(
      'SELECT rowid AS seq, * FROM commands WHERE action = ? ORDER BY asked_at DESC, rowid DESC',
      action,
    )
    .map((r) => ({
      id: r.id,
      seq: r.seq,
      target: r.target,
      state: r.state,
      askedBy: r.asked_by,
      askedAt: r.asked_at ?? '',
      decidedBy: r.approved_by,
      result: r.result === null ? null : JSON.parse(r.result),
      input: JSON.parse(r.input),
    }));

/** JSON with the keys in order, so the same body always has the same hash. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export interface Request {
  /** The idempotency key that the page made for this one click. */
  key: string;
  /** The input, already checked by the command. */
  input: unknown;
  /** The revision of the target that the person saw. */
  rev?: number;
  actor: Actor;
}

const SERVER = { name: 'Console server', role: 'system' };
const UNKNOWN = 'The server stopped while this ran. The result is not known, and it is not tried again.';
const STALE = 'This changed after you looked at it. Load it again, then decide.';
const UNSTORED =
  'The change ran, and its end state could not be stored. The result is not known, and it is not tried again.';

export function createJournal(
  store: Store,
  options: { label: Label; provider?: Provider; now?: () => string },
) {
  const now = options.now ?? (() => new Date().toISOString());
  const find = (read: Reader, id: string): Row | undefined =>
    read.get<Row>('SELECT * FROM commands WHERE id = ?', id);
  const must = (read: Reader, command: Command, id: string): Row => {
    const row = find(read, id);
    if (!row || row.action !== command.action) throw new Refusal(404, 'There is no such request.');
    return row;
  };
  /** Moves a command to a state, with its audit line. Both are in the caller's transaction. */
  const move = (
    tx: Tx,
    row: Row,
    state: State,
    actor: { name: string; role: string },
    more: Partial<Row> = {},
    detail: Record<string, unknown> = {},
  ): Row => {
    const next = { ...row, ...more, state };
    tx.run(
      'UPDATE commands SET state = ?, approved_by = ?, label = ?, result = ?, seen = ?, updated_at = ? WHERE id = ?',
      next.state,
      next.approved_by,
      next.label,
      next.result,
      next.seen,
      now(),
      row.id,
    );
    append(tx, {
      at: now(),
      actor,
      action: row.action,
      target: row.target,
      command: row.id,
      detail: { state, ...(next.label ? { label: next.label } : {}), ...detail },
    });
    return next;
  };
  const operation = (command: OperationCommand) => {
    const found =
      options.provider &&
      Object.hasOwn(options.provider, command.operation) &&
      options.provider[command.operation];
    if (!found) throw new Refusal(409, 'This change is not open in this mode.');
    return found;
  };

  return {
    /** At start, after the lock is held: what was running when the server stopped has an unknown result. */
    recover(): number {
      return store.tx((tx) => {
        const rows = tx.all<Row>(`SELECT * FROM commands WHERE state = 'started' ORDER BY asked_at, id`);
        for (const row of rows) move(tx, row, 'unknown', SERVER, {}, { why: UNKNOWN });
        return rows.length;
      });
    },

    /** A new request. A change is done here, in one transaction. An operation waits for its approval. */
    submit(command: Command, request: Request): CommandView {
      const hash = createHash('sha256')
        .update(stable({ action: command.action, input: request.input, rev: request.rev ?? null }))
        .digest('hex');
      return store.tx((tx) => {
        const first =
          tx.get<Row>('SELECT * FROM commands WHERE key = ?', request.key) ??
          tx.get<Row>(
            'SELECT c.* FROM commands c JOIN command_keys k ON k.command_id = c.id WHERE k.key = ?',
            request.key,
          );
        if (first) {
          // The same click again: the same answer, and nothing is written.
          const same =
            first.body_hash === hash &&
            first.action === command.action &&
            first.asked_by === request.actor.name;
          if (same) return view(first);
          throw new Refusal(409, 'This key was used for another request.');
        }
        // One ask makes one request (Goal N, #577): the same person asking the same operation with the same input while it
        // still waits gets that request back. No second row, so the list never shows two of the same ask.
        if (command.kind !== 'change') {
          const open = tx.get<Row>(
            `SELECT * FROM commands WHERE action = ? AND body_hash = ? AND asked_by = ? AND state = 'asked' ORDER BY asked_at DESC LIMIT 1`,
            command.action,
            hash,
            request.actor.name,
          );
          if (open) {
            // Remember this key too: the same click again after the request is decided gets the same answer.
            tx.run('INSERT INTO command_keys (key, command_id) VALUES (?, ?)', request.key, open.id);
            return view(open);
          }
        }
        if (command.revision && command.revision(tx, request.input) !== request.rev)
          throw new Refusal(409, STALE);

        const done = command.kind === 'change';
        const result = done ? command.change(tx, request.input, request.actor) : null;
        const row: Row = {
          id: randomUUID(),
          key: request.key,
          body_hash: hash,
          action: command.action,
          target: command.target(request.input),
          seen_rev: request.rev ?? null,
          input: JSON.stringify(request.input),
          asked_by: request.actor.name,
          approved_by: null,
          label: null,
          state: done ? 'done' : 'asked',
          result: done ? JSON.stringify(result ?? null) : null,
          seen: null,
        };
        tx.run(
          `INSERT INTO commands (id, key, body_hash, action, target, seen_rev, input, asked_by, state, result, asked_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          row.id,
          row.key,
          row.body_hash,
          row.action,
          row.target,
          row.seen_rev,
          row.input,
          row.asked_by,
          row.state,
          row.result,
          now(),
          now(),
        );
        append(tx, {
          at: now(),
          actor: request.actor,
          action: row.action,
          target: row.target,
          command: row.id,
          detail: { state: row.state },
        });
        return view(row);
      });
    },

    /** The approval, and then the run. The label is this server's own: a request can never name it. */
    async approve(
      command: OperationCommand,
      request: { id: string; actor: Actor; bridge?: Bridge; decision?: Record<string, unknown> },
    ): Promise<CommandView> {
      const provider = operation(command);
      // Steps 1 and 2: `approved`, then `started`. Each is committed with its audit line before the provider is called.
      const approved = store.tx((tx) => {
        const row = must(tx, command, request.id);
        // The second look (M2, decision 5): another person decides, whatever the roles allow. A read-only check
        // (M5, decision 2) is the one exception: the kernel lets only the closed read-only list carry the flag.
        if (row.asked_by === request.actor.name && !command.readOnly)
          throw new Refusal(403, 'Another person must decide this request: you asked for it.');
        command.mayDecide?.(tx, JSON.parse(row.input), request.actor);
        const mine = row.approved_by === request.actor.name;
        if (row.state !== 'asked' && !mine)
          throw new Refusal(
            409,
            'This request is already decided by someone else. Reload the list to see the answer.',
          );
        // A request that ended as "Did not start" is final (ADR 0010): its own approver cannot approve it again.
        // A new try is a new request, with the approving manager's reason at that new approval.
        if (row.state === 'failed') throw new Refusal(409, 'This request did not start. Ask again.');
        // The same approval again. After `started` it is only read. A request that stopped at `approved`
        // (the server ended between the two steps) never reached the provider, so it goes on from there.
        if (row.state !== 'asked' && row.state !== 'approved') return null;
        const input: unknown = JSON.parse(row.input);
        if (command.revision && command.revision(tx, input) !== row.seen_rev) throw new Refusal(409, STALE);
        if (row.state === 'approved') return row;
        return move(tx, row, 'approved', request.actor, {
          approved_by: request.actor.name,
          label: options.label,
        });
      });
      if (!approved) return view(must(store.read, command, request.id));
      const started = store.tx((tx) => {
        const row = must(tx, command, request.id);
        if (row.state !== 'approved')
          throw new Refusal(
            409,
            'This request is already decided by someone else. Reload the list to see the answer.',
          );
        return move(tx, row, 'started', request.actor);
      });

      // Step 3: outside any transaction.
      const input: unknown = JSON.parse(started.input);
      let end: { state: 'done' | 'failed'; result: unknown };
      try {
        end = {
          state: 'done',
          result:
            (await provider.apply(input, {
              bridge: request.bridge,
              who: request.actor.name,
              decision: request.decision,
            })) ?? null,
        };
      } catch (error) {
        end = {
          state: 'failed',
          result: { error: error instanceof Error ? error.message.slice(0, 300) : 'It failed.' },
        };
      }

      // Step 4: the end state, the result and the audit line, in one transaction.
      try {
        return store.tx((tx) => {
          const row = must(tx, command, request.id);
          if (row.state !== 'started') throw new Error(`The command ${row.id} is ${row.state}, not started.`);
          if (end.state === 'done') command.applied?.(tx, input, end.result);
          return view(move(tx, row, end.state, request.actor, { result: JSON.stringify(end.result) }));
        });
      } catch (error) {
        // The provider has answered, and step 4 failed: the module's own write broke, or the result cannot
        // be written. Nothing of step 4 is stored. The command must not stay `started`, where nobody can
        // read it back until the next start. It becomes `unknown`, as after a stop, and is never applied again.
        console.error(
          'A command could not store its end state:',
          error instanceof Error ? error.message : error,
        );
        return store.tx((tx) => {
          const row = must(tx, command, request.id);
          if (row.state !== 'started') throw error;
          return view(move(tx, row, 'unknown', SERVER, {}, { why: UNSTORED }));
        });
      }
    },

    /** For an unknown result only: asks the provider what it sees, and records that. It never applies again. */
    async readBack(command: OperationCommand, request: { id: string; actor: Actor }): Promise<CommandView> {
      const provider = operation(command);
      const before = must(store.read, command, request.id);
      if (before.state !== 'unknown')
        throw new Refusal(409, 'Only a request with an unknown result can be read back.');
      if (!provider.check) throw new Refusal(409, 'This operation has no read-back.');
      const seen = (await provider.check(JSON.parse(before.input))) ?? null;
      return store.tx((tx) => {
        const row = must(tx, command, request.id);
        if (row.state !== 'unknown')
          throw new Refusal(409, 'Only a request with an unknown result can be read back.');
        return view(
          move(tx, row, 'unknown', request.actor, { seen: JSON.stringify(seen) }, { readBack: seen }),
        );
      });
    },
  };
}
export type Journal = ReturnType<typeof createJournal>;
