// What a server module is. Add a feature = add a folder with one of these, and one line in modules/index.ts.
import type { Hono } from 'hono';
import type { Db } from './db.ts';
import type { Env } from './http.ts';

export interface ServerModule {
  id: string;
  /** SQL, applied once each, in order. Never edit an applied entry: add a new one. */
  migrations?: string[];
  /** HTTP routes under /api. */
  routes?: (api: Hono<Env>) => void;
  /** Fill an empty MOCK database. LIVE has its own collectors (not in this prototype). */
  seedMock?: (db: Db) => void;
}

/** Applies each module's new migrations, and records them. */
export function migrate(db: Db, modules: ServerModule[]) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (module TEXT NOT NULL, version INTEGER NOT NULL, applied_at TEXT NOT NULL, PRIMARY KEY (module, version)) STRICT');
  const done = db.prepare('SELECT 1 FROM schema_migrations WHERE module = ? AND version = ?');
  const mark = db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?)');
  for (const m of modules) (m.migrations ?? []).forEach((sql, i) => {
    if (done.get(m.id, i + 1)) return;
    db.exec('BEGIN IMMEDIATE');
    try { db.exec(sql); mark.run(m.id, i + 1, new Date().toISOString()); db.exec('COMMIT'); }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  });
}
