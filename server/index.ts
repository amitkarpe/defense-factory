import { serve } from '@hono/node-server';
import { mkdirSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.ts';
import { createApi } from './api.ts';
process.umask(0o077); // the cache and its WAL/SHM files are private from the first byte
const path = resolve(process.env.DF_ESTATE_DB ?? `${homedir()}/.config/defense-factory/estate.sqlite`);
const repo = resolve(dirname(fileURLToPath(import.meta.url)),'..');
if (path === repo || path.startsWith(repo+sep)) throw new Error('Estate cache must be outside Git');
mkdirSync(dirname(path),{recursive:true,mode:0o700});
const db = openStore(path);
chmodSync(path,0o600);
const server = serve({fetch:createApi(db,process.env.DF_ESTATE_ORIGIN).fetch,hostname:'127.0.0.1',port:Number(process.env.DF_ESTATE_PORT ?? 4704)});
console.log('Estate server ready on loopback (MOCK default)');
for (const signal of ['SIGTERM','SIGINT'] as const) process.on(signal,() => server.close(() => {db.close();process.exit(0);}));
