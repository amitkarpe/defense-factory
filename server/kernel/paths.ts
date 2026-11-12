// The database lives outside Git, readable by this user only. Symlinks are followed before the check.
import { chmodSync, existsSync, mkdirSync, realpathSync, lstatSync, readlinkSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

function canonical(path:string,seen=new Set<string>()):string {
  try{return realpathSync(path);}catch(error){
    if(!['ENOENT','ELOOP'].includes((error as NodeJS.ErrnoException).code??''))throw error;
    if(seen.has(path))throw new Error('Database path contains a symlink loop');seen.add(path);
    try{if(lstatSync(path).isSymbolicLink())return canonical(resolve(dirname(path),readlinkSync(path)),seen);}
    catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    return join(canonical(dirname(path),seen),basename(path));
  }
}
export function privateDbPath(wanted: string, repo: string): string {
  const real = canonical(resolve(wanted));
  const root = realpathSync(repo);
  if (real === root || real.startsWith(root + sep)) throw new Error('The database must be outside the repository');
  mkdirSync(dirname(real), { recursive: true, mode: 0o700 });
  chmodSync(dirname(real), 0o700);
  for(const file of [real+'-wal',real+'-shm']){
    try{if(lstatSync(file).isSymbolicLink())throw new Error('Database sidecars must not be links');}
    catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  }
  for (const file of [real, real + '-wal', real + '-shm']) if (existsSync(file)) chmodSync(file, 0o600);
  return real;
}
