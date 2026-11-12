// The database lives outside Git, readable by this user only. Symlinks are followed before the check.
import { chmodSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

export function privateDbPath(wanted: string, repo: string): string {
  const folder = dirname(resolve(wanted));
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const real = join(realpathSync(folder), basename(wanted));
  const root = realpathSync(repo);
  if (real === root || real.startsWith(root + sep)) throw new Error('The database must be outside the repository');
  if (existsSync(real) && realpathSync(real) !== real) throw new Error('The database path must not be a link');
  chmodSync(dirname(real), 0o700);
  for (const file of [real, real + '-wal', real + '-shm']) if (existsSync(file)) chmodSync(file, 0o600);
  return real;
}
