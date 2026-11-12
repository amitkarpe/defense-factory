// The audit trail: append-only, written by the server in the same transaction as the change it records.
import type { Db } from './db.ts';
import type { Actor } from './auth.ts';

export const AUDIT_MIGRATION = `CREATE TABLE events (
  seq INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, role TEXT NOT NULL, action TEXT NOT NULL,
  target_kind TEXT NOT NULL, target_id TEXT NOT NULL, request_id TEXT, detail TEXT NOT NULL DEFAULT '{}'
) STRICT;
CREATE INDEX events_target ON events (target_kind, target_id, seq);
CREATE TRIGGER events_no_update BEFORE UPDATE ON events BEGIN SELECT raise(ABORT, 'The audit trail is append-only'); END;
CREATE TRIGGER events_no_delete BEFORE DELETE ON events BEGIN SELECT raise(ABORT, 'The audit trail is append-only'); END;`;

export interface Event { at?: string; action: string; kind: string; id: string; request?: string; detail?: unknown }

export function record(db: Db, actor: Actor, event: Event) {
  db.prepare('INSERT INTO events (at, actor, role, action, target_kind, target_id, request_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(event.at ?? new Date().toISOString(), actor.name, actor.role, event.action, event.kind, event.id, event.request ?? null, JSON.stringify(event.detail ?? {}));
}

export const trail = (db: Db, kind: string, id: string) =>
  db.prepare('SELECT seq, at, actor, role, action, request_id, detail FROM events WHERE target_kind = ? AND target_id = ? ORDER BY seq').all(kind, id);
