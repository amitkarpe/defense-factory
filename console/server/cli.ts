// Backup, restore and check, by hand:
//   node console/server/cli.ts check [file]             the database of this mode, or a file
//   node console/server/cli.ts backup <new file>        a snapshot of the database of this mode
//   node console/server/cli.ts restore <backup> <new file>
// They only read the database, so the server can run. Exit 0: done, and the check passed.
import { readConfig } from './config.ts';
import { backupFile, checkFile, restoreFile } from './kernel/backup.ts';
import { storeFile } from './kernel/db.ts';
import { stepsFor } from './kernel/migrate.ts';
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
  else {
    console.error('Use: check [file] | backup <new file> | restore <backup> <new file>');
    process.exit(2);
  }
} catch (error) {
  console.error(`STOP: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
