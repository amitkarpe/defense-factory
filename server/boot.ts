// Opens one database, brings it to the current schema, and fills an empty MOCK database with the sample estate.
import { openDb, tx, type Db } from './kernel/db.ts';
import { migrate } from './kernel/module.ts';
import { MODULES } from './modules/index.ts';

export function bootMock(path = ':memory:'): Db {
  const db = openDb(path);
  migrate(db, MODULES);
  if (!db.prepare('SELECT 1 FROM accounts LIMIT 1').get()) tx(db, () => { for (const m of MODULES) m.seedMock?.(db); });
  return db;
}
