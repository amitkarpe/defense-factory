import { realpathSync, lstatSync, readlinkSync } from 'node:fs';
import { resolve, dirname, basename, sep } from 'node:path';

/** The real place a path points to, following symlinks; the part that does not exist yet is kept as written. */
export function realPath(p: string): string {
  try { return realpathSync(p); } catch {
    try { if (lstatSync(p).isSymbolicLink()) return realPath(resolve(dirname(p), readlinkSync(p))); } catch { /* not there */ }
    return resolve(realPath(dirname(p)), basename(p));
  }
}

/** Returns the real cache path, or throws when it would land inside the checkout (Git). */
export function cachePathOutside(wanted: string, repo: string): string {
  const real = realPath(resolve(wanted)), root = realPath(repo);
  if (real === root || real.startsWith(root + sep)) throw new Error('Estate cache must be outside Git');
  return real;
}
