import { serve } from '@hono/node-server';
import { chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootMock } from './boot.ts';
import { createApp } from './kernel/http.ts';
import { samplePeople } from './kernel/auth.ts';
import { privateDbPath } from './kernel/paths.ts';
import { MODULES } from './modules/index.ts';
import { PEOPLE } from '../docs/foundation/proto-kit/mockdata.ts';

process.umask(0o077); // SQLite makes its -wal and -shm files itself; they must be private too
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.DF_ESTATE_PORT ?? 4471);
const path = privateDbPath(process.env.DF_ESTATE_DB ?? `${homedir()}/.config/defense-factory/foundation-mock.sqlite`, repo);
const mock = bootMock(path);
chmodSync(path, 0o600);

// The page may be opened by its named host or by its port. Both are this Mac only.
const origins = [process.env.DF_ESTATE_ORIGIN, `http://127.0.0.1:${port - 1}`, `http://localhost:${port - 1}`].filter((o): o is string => !!o);
// Only the MOCK store exists here. LIVE is a second file, opened only behind a token and a role (not in this prototype).
const app = createApp({ stores: { MOCK: mock }, auth: samplePeople(PEOPLE), origins, modules: MODULES });
const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port });
console.log(`Foundation server ready on 127.0.0.1:${port} (MOCK)`);
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => server.close(() => { mock.close(); process.exit(0); }));
