import { serve } from '@hono/node-server';
import { mkdirSync, chmodSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.ts';
import { createApi } from './api.ts';
import { cachePathOutside } from './path.ts';
// SQLite creates WAL/SHM before seeding; secure new and surviving sidecars first.
process.umask(0o077);
const repo = resolve(dirname(fileURLToPath(import.meta.url)),'..');
// Follow symlinks before the check, so an alias into the checkout cannot put the cache in Git.
const path = cachePathOutside(process.env.DF_ESTATE_DB ?? `${homedir()}/.config/defense-factory/estate.sqlite`,repo);
mkdirSync(dirname(path),{recursive:true,mode:0o700});
for(const file of [path,path+'-wal',path+'-shm'])if(existsSync(file))chmodSync(file,0o600);
const db = openStore(path);
chmodSync(path,0o600);
const server = serve({fetch:createApi(db,process.env.DF_ESTATE_ORIGIN).fetch,hostname:'127.0.0.1',port:Number(process.env.DF_ESTATE_PORT ?? 4704)});
console.log('Estate server ready on loopback (MOCK default)');
for (const signal of ['SIGTERM','SIGINT'] as const) process.on(signal,() => server.close(() => {db.close();process.exit(0);}));
