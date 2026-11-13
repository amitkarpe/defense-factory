// The kernel's only door to SQLite: no other console file names node:sqlite
// (docs/foundation/M1.md, section 2, rule 3).
// It has the runtime check, the database with its one writer and its lock, and tx().
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { Mode } from './mode.ts';

type Sqlite = typeof import('node:sqlite');

/** The oldest Node that the console server supports. A minimum, not a pin: the check below decides. */
export const MIN_NODE = 24;

/**
 * What this runtime lacks for the console server. An empty list means that it can start.
 * node:sqlite is still a release candidate, so the four things the kernel uses are tested, not assumed.
 */
export function runtimeProblems(
  nodeVersion: string = process.versions.node,
  sqlite: Partial<Sqlite> | null = process.getBuiltinModule?.('node:sqlite') ?? null,
): string[] {
  const problems: string[] = [];
  const major = Number(nodeVersion.split('.')[0]);
  if (!(major >= MIN_NODE))
    problems.push(`Node ${MIN_NODE} or newer is needed; this is Node ${nodeVersion}.`);
  if (!sqlite) return [...problems, 'This Node has no node:sqlite.'];

  if (typeof sqlite.backup !== 'function') problems.push('node:sqlite has no backup().');
  if (typeof sqlite.DatabaseSync !== 'function') return [...problems, 'node:sqlite has no DatabaseSync.'];
  try {
    const db = new sqlite.DatabaseSync(':memory:');
    try {
      if (typeof db.isTransaction !== 'boolean') problems.push('A database has no isTransaction.');
      try {
        db.exec('CREATE TABLE runtime_check (n INTEGER NOT NULL) STRICT');
      } catch {
        problems.push('SQLite here has no STRICT tables.');
      }
    } finally {
      db.close();
    }
  } catch {
    problems.push('node:sqlite cannot open a database in memory.');
  }
  return problems;
}

/** Stops the start with one clear line when the runtime lacks something. */
export function requireRuntime(problems: string[] = runtimeProblems()): void {
  if (problems.length) throw new Error(`The console server cannot start. ${problems.join(' ')}`);
}

// ---------- the database (docs/foundation/M1.md, section 4) ----------

/** The root of the checkout. A database is never kept inside it. */
const CHECKOUT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));

/** What a read gets: it can ask, and it cannot change. */
export interface Reader {
  get<T = Record<string, unknown>>(sql: string, ...values: SQLInputValue[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, ...values: SQLInputValue[]): T[];
}
/** What a change gets, for the time of one transaction only. */
export interface Tx extends Reader {
  run(sql: string, ...values: SQLInputValue[]): number;
  /** SQL with no values, for a migration step. */
  exec(sql: string): void;
}

export interface Store {
  /** The database file. */
  path: string;
  mode: Mode;
  /** A read-only connection. A handler of a read gets this one and nothing else. */
  read: Reader;
  /**
   * One transaction on the one writer connection. The function is not async: a transaction is never held
   * across a network call. When it throws, nothing of it is stored.
   */
  tx<T>(change: (tx: Tx) => T): T;
  /** How many rows the writer connection has changed since it opened. A read must leave it as it is. */
  changes(): number;
  close(): void;
}

const sqlite = (): Sqlite => {
  const found = process.getBuiltinModule?.('node:sqlite');
  if (!found) throw new Error('This Node has no node:sqlite.');
  return found;
};

function reader(db: DatabaseSync, open: () => boolean = () => true): Reader {
  const live = () => {
    if (!open()) throw new Error('This transaction has ended.');
  };
  return {
    get: <T>(sql: string, ...values: SQLInputValue[]) => (
      live(),
      db.prepare(sql).get(...values) as T | undefined
    ),
    all: <T>(sql: string, ...values: SQLInputValue[]) => (live(), db.prepare(sql).all(...values) as T[]),
  };
}

export const storeFile = (dir: string, mode: Mode): string =>
  join(dir, `console-${mode.toLowerCase()}.sqlite`);
const lockFile = (dir: string, mode: Mode): string => join(dir, `console-${mode.toLowerCase()}.lock`);

/** The real path of a path whose last parts may not exist yet. Symbolic links are followed. */
function realPath(path: string): string {
  let known = path;
  const rest: string[] = [];
  while (!existsSync(known)) {
    rest.unshift(known.slice(dirname(known).length + 1));
    const up = dirname(known);
    if (up === known) break;
    known = up;
  }
  return join(realpathSync(known), ...rest);
}

/** Makes the private folder, or tightens it. A folder inside the checkout is refused. */
export function privateFolder(dir: string, checkout: string = CHECKOUT): string {
  const real = realPath(dir);
  if (real === checkout || real.startsWith(checkout + sep)) {
    throw new Error(`The console database cannot be inside the checkout (${real}). It would reach Git.`);
  }
  mkdirSync(real, { recursive: true, mode: 0o700 });
  if (!statSync(real).isDirectory()) throw new Error(`${real} is not a folder.`);
  if (statSync(real).mode & 0o077) chmodSync(real, 0o700);
  const mode = statSync(real).mode & 0o777;
  if (mode & 0o077) throw new Error(`The folder ${real} is open to other users (mode ${mode.toString(8)}).`);
  return real;
}

/** Makes a file for this user only before SQLite opens it, so its sidecar files get the same mode. */
function privateFile(path: string): void {
  closeSync(openSync(path, 'a', 0o600));
  if (statSync(path).mode & 0o077) chmodSync(path, 0o600);
}

/** The files of a store that exist now and are open to another user. An empty list is the pass. */
export function openFiles(dir: string, mode: Mode): string[] {
  const names = [storeFile(dir, mode), lockFile(dir, mode)].flatMap((f) => [
    f,
    `${f}-wal`,
    `${f}-shm`,
    `${f}-journal`,
  ]);
  return names.filter((f) => existsSync(f) && (statSync(f).mode & 0o077) !== 0);
}

/**
 * Opens the database of this mode as its one writer.
 * The lock is an exclusive SQLite transaction on a small file beside the database. The operating system holds it,
 * and frees it when this process ends, however it ends. No process ever deletes the lock file.
 */
export function openStore(options: { dir: string; mode: Mode; checkout?: string }): Store {
  const { DatabaseSync } = sqlite();
  const dir = privateFolder(options.dir, options.checkout);
  const path = storeFile(dir, options.mode);

  privateFile(lockFile(dir, options.mode));
  const lock = new DatabaseSync(lockFile(dir, options.mode));
  try {
    lock.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE');
  } catch {
    lock.close();
    throw new Error(`Another console server is the writer of ${path}. Only one may run.`);
  }

  let db: DatabaseSync | undefined;
  let readOnly: DatabaseSync | undefined;
  const close = (): void => {
    for (const each of [readOnly, db, lock]) {
      try {
        each?.close();
      } catch {
        /* already closed */
      }
    }
  };
  try {
    privateFile(path);
    db = new DatabaseSync(path);
    db.exec(
      'PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 2000',
    );
    const writer = db;

    // The file records its mode: a MOCK server never opens a LIVE file, and the reverse (A6).
    writer.exec('CREATE TABLE IF NOT EXISTS store (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT');
    const recorded = writer.prepare(`SELECT value FROM store WHERE key = 'mode'`).get() as
      { value: string } | undefined;
    if (!recorded) writer.prepare(`INSERT INTO store (key, value) VALUES ('mode', ?)`).run(options.mode);
    else if (recorded.value !== options.mode) {
      throw new Error(`${path} is a ${recorded.value} database. A ${options.mode} server does not open it.`);
    }

    const tx = <T>(change: (tx: Tx) => T): T => {
      if (writer.isTransaction) throw new Error('A transaction is already open.');
      let open = true;
      const handle: Tx = {
        ...reader(writer, () => open),
        run: (sql, ...values) => {
          if (!open) throw new Error('This transaction has ended.');
          return Number(writer.prepare(sql).run(...values).changes);
        },
        exec: (sql) => {
          if (!open) throw new Error('This transaction has ended.');
          writer.exec(sql);
        },
      };
      writer.exec('BEGIN IMMEDIATE');
      try {
        const result = change(handle);
        if (result instanceof Promise)
          throw new Error('A transaction cannot wait: its function must not be async.');
        writer.exec('COMMIT');
        return result;
      } catch (error) {
        if (writer.isTransaction) writer.exec('ROLLBACK');
        throw error;
      } finally {
        open = false;
      }
    };

    readOnly = new DatabaseSync(path, { readOnly: true });
    readOnly.exec('PRAGMA busy_timeout = 2000');
    const open = openFiles(dir, options.mode);
    if (open.length) throw new Error(`These files are open to other users: ${open.join(', ')}.`);
    return {
      path,
      mode: options.mode,
      read: reader(readOnly),
      tx,
      changes: () => Number((writer.prepare('SELECT total_changes() AS n').get() as { n: number }).n),
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

/** Opens a database file to read it only. It needs no lock. Used by backup, check and the tests. */
export function openReadOnly(
  path: string,
): Reader & { close(): void; backupTo(out: string): Promise<number> } {
  const { DatabaseSync, backup } = sqlite();
  const db = new DatabaseSync(path, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 2000');
  return { ...reader(db), close: () => db.close(), backupTo: (out) => backup(db, out) };
}
