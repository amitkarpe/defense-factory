// Backup, restore and check (docs/foundation/M1.md, section 4.1). These only read the database, so they need no lock.
// A backup is one consistent snapshot: every line committed before it began is in it.
// A line committed while it runs may or may not be.
import { constants, copyFileSync, chmodSync, existsSync, lstatSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { eventProblems } from './audit.ts';
import { openReadOnly, privateFolder } from './db.ts';
import { missingSteps, recordedProblems, type Steps } from './migrate.ts';

/** What is wrong with a database file. An empty list is the pass. */
export function checkFile(path: string, wanted: Steps[]): string[] {
  if (!existsSync(path)) return [`There is no file ${path}.`];
  let db: ReturnType<typeof openReadOnly> | undefined;
  try {
    db = openReadOnly(path);
    const integrity = db
      .all<{ integrity_check: string }>('PRAGMA integrity_check')
      .map((r) => r.integrity_check);
    return [
      ...(integrity.join() === 'ok' ? [] : [`SQLite's integrity check: ${integrity.slice(0, 3).join('; ')}`]),
      ...(db.get(`SELECT value FROM store WHERE key = 'mode'`) ? [] : ['The file does not record its mode.']),
      ...recordedProblems(db, wanted),
      ...missingSteps(db, wanted).map(
        (s) => `The database lacks step ${s.step} of the module "${s.module}".`,
      ),
      ...eventProblems(db),
    ];
  } catch (error) {
    return [
      `${path} cannot be read as a console database: ${error instanceof Error ? error.message : error}`,
    ];
  } finally {
    db?.close();
  }
}

/**
 * The real place of a new file, in a private folder outside the checkout. Anything that has this name already
 * is in the way, also a symbolic link that leads nowhere: writing "to" it would make a file somewhere else.
 */
const newPrivateFile = (path: string): string => {
  const real = join(privateFolder(dirname(path)), basename(path));
  if (lstatSync(real, { throwIfNoEntry: false })) {
    throw new Error(`${path} exists already. A backup or a restore never writes over a file.`);
  }
  return real;
};

/** Writes a snapshot of the database to a new file, with SQLite's own backup. */
export async function backupFile(from: string, out: string): Promise<void> {
  const real = newPrivateFile(out);
  const db = openReadOnly(from);
  try {
    await db.backupTo(real);
  } finally {
    db.close();
  }
  chmodSync(real, 0o600);
}

/** Copies a backup to a new file and checks it. The server is started on the new file by hand, after the check passed. */
export function restoreFile(backup: string, to: string, wanted: Steps[]): string[] {
  const before = checkFile(backup, wanted);
  if (before.length) return before;
  const real = newPrivateFile(to);
  copyFileSync(backup, real, constants.COPYFILE_EXCL);
  chmodSync(real, 0o600);
  return checkFile(real, wanted);
}
