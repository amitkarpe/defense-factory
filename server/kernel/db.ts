// The kernel's only door to SQLite. One file per mode: MOCK and LIVE never share a database.
import { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;
export type Mode = 'MOCK' | 'LIVE';

export function openDb(path = ':memory:'): Db {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  return db;
}

/** One short transaction. Never hold it across a network call. Inside another transaction it joins that one. */
export function tx<T>(db: Db, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try { const result = work(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

/** A refusal the page may show as it is, with its HTTP status. */
export class Refusal extends Error {
  status: 400 | 401 | 403 | 404 | 409;
  constructor(status: 400 | 401 | 403 | 404 | 409, message: string) { super(message); this.status = status; }
}
