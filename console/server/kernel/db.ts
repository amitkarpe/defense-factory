// The kernel's only door to SQLite: no other console file names node:sqlite
// (docs/foundation/M1.md, section 2, rule 3).
// Slice 1 has the runtime check. Slice 2 adds the database, tx() and the writer lock.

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
