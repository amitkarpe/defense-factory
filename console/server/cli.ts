// Backup, restore and check, by hand:
//   node console/server/cli.ts check [file]             the database of this mode, or a file
//   node console/server/cli.ts backup <new file>        a snapshot of the database of this mode
//   node console/server/cli.ts restore <backup> <new file>
//   node console/server/cli.ts import                   LIVE: the lab's log into the database (M3 slice 2)
// The first three only read the database, so the server can run. Exit 0: done, and the check passed.
// The import writes the database, so it takes the server's lock: stop the console server first. It only reads the log.
import { readConfig } from './config.ts';
import { backupFile, checkFile, restoreFile } from './kernel/backup.ts';
import { openStore, storeFile } from './kernel/db.ts';
import { migrate, stepsFor } from './kernel/migrate.ts';
import { compareLog, fileSource, followLog, logFile } from './modules/audit/api.ts';
import { MODULES } from './modules/index.ts';

const [what, first, second] = process.argv.slice(2);
const wanted = stepsFor(MODULES);
const report = (path: string, problems: string[]): void => {
  if (!problems.length) return console.log(`ok: ${path} passed the check. The audit lines are unbroken.`);
  for (const problem of problems) console.error(`STOP: ${problem}`);
  process.exit(1);
};
try {
  const config = readConfig();
  const live = storeFile(config.dir, config.mode);
  if (what === 'check') report(first ?? live, checkFile(first ?? live, wanted));
  else if (what === 'backup' && first) {
    await backupFile(live, first);
    report(first, checkFile(first, wanted));
  } else if (what === 'restore' && first && second) report(second, restoreFile(first, second, wanted));
  else if (what === 'import' && !first) {
    if (config.mode !== 'LIVE') throw new Error("The lab's log goes into the LIVE database only.");
    const file = fileSource(logFile(process.env));
    const text = file.rev() === 'none' ? null : file.text();
    const store = openStore({ dir: config.dir, mode: config.mode });
    migrate(store, wanted);
    const done = store.tx((tx) => followLog(tx, text));
    const problems = compareLog(store.read, text ?? '');
    store.close();
    if (problems.length) report(live, problems);
    console.log(
      `ok: ${done.total} log lines in the database (${done.added} added, ${done.changed} changed, ${done.removed} removed). They equal the log.`,
    );
  } else {
    console.error('Use: check [file] | backup <new file> | restore <backup> <new file> | import');
    process.exit(2);
  }
} catch (error) {
  console.error(`STOP: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
