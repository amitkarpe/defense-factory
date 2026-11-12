import { serve } from '@hono/node-server';
import { mkdirSync, chmodSync, existsSync, lstatSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.ts';
import { createApi } from './api.ts';
import {privatePath,estateDatabasePath} from './private.ts';
import {cachePathOutside} from './path.ts';
// SQLite creates WAL/SHM before seeding; secure new and surviving sidecars first.
process.umask(0o077);
const repo = resolve(dirname(fileURLToPath(import.meta.url)),'..');
const path = cachePathOutside(privatePath(estateDatabasePath()),repo);
mkdirSync(dirname(path),{recursive:true,mode:0o700});
for(const file of [path,path+'-wal',path+'-shm']){privatePath(file);if(existsSync(file)){if(!lstatSync(file).isFile())throw new Error('Cache files must be regular files');chmodSync(file,0o600);}}
const db = openStore(path);
chmodSync(path,0o600);
const port = Number(process.env.DF_ESTATE_PORT ?? 4704), origin = process.env.DF_ESTATE_ORIGIN;
// A preview is opened by its named host or by its port (the page port is this port - 1). Both are this Mac only.
const server = serve({fetch:createApi(db,origin?[origin,`http://127.0.0.1:${port-1}`,`http://localhost:${port-1}`]:undefined).fetch,hostname:'127.0.0.1',port});
console.log('Estate server ready on loopback (MOCK default)');
for (const signal of ['SIGTERM','SIGINT'] as const) process.on(signal,() => server.close(() => {db.close();process.exit(0);}));
