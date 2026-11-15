// One owner for each route (docs/foundation/M1.md, section 1). This test reads the old servers' source and
// the console server's route table, and compares them with routes.json, in both directions. Run: node --test console/contract/*.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authFor } from '../server/kernel/auth.ts';
import { createApp } from '../server/kernel/http.ts';
import { MODULES } from '../server/modules/index.ts';
import { tempStore } from '../server/test/store.ts';
import { codeFiles, read, readJson } from './source.ts';

interface Route {
  method: string;
  path: string;
  owner: string;
  readOnly?: boolean;
  writes?: string;
}
interface RouteFile {
  owners: Record<string, { prefix: string; what: string }>;
  routes: Route[];
}

const file = readJson<RouteFile>('console/contract/routes.json');
const key = (r: Pick<Route, 'method' | 'path'>): string => `${r.method} ${r.path}`;
const listed = (owner: string): string[] =>
  file.routes
    .filter((r) => r.owner === owner)
    .map(key)
    .sort();

const QUOTED = /"(\/api\/[a-z0-9/-]+)"/g;
// A job or a run by its id: /^\/api\/costs\/jobs\/([0-9a-f-]{36})$/ is written here as /api/costs/jobs/:id
const BY_ID = /\/\^((?:\\\/[a-z0-9-]+)+)\\\/\(\[0-9a-f-\]\{36\}\)\$\//g;
const WITH_METHOD = /req\.method === "(GET|POST)" && req\.url === "(\/api\/[a-z0-9/-]+)"/g;

/** The /api paths in a piece of source. A text that ends with "/" is a prefix check, not a route. */
function apiPaths(text: string): string[] {
  const quoted = [...text.matchAll(QUOTED)].map((m) => m[1]).filter((p) => !p.endsWith('/'));
  const byId = [...text.matchAll(BY_ID)].map((m) => `${m[1].replaceAll('\\/', '/')}/:id`);
  return [...quoted, ...byId];
}

/** The routes that the old bridge serves, read from its source. */
function bridgeRoutes(): string[] {
  const GET = 'if (req.method === "GET") {';
  const POST = 'if (req.method === "POST") {';
  let text = read('bridge/server.ts');
  const found = new Set<string>();
  // A route that names its method on its own line (the live agent feed).
  for (const m of text.matchAll(WITH_METHOD)) found.add(`${m[1]} ${m[2]}`);
  text = text.replace(WITH_METHOD, '');

  const get = text.indexOf(GET);
  const post = text.indexOf(POST);
  assert.ok(
    get > 0 && post > get,
    'bridge/server.ts no longer has one GET block followed by one POST block. Update this test.',
  );
  assert.deepEqual(
    apiPaths(text.slice(0, get)),
    [],
    'bridge/server.ts names an /api path before its route blocks',
  );
  for (const p of apiPaths(text.slice(get, post))) found.add(`GET ${p}`);
  for (const p of apiPaths(text.slice(post))) found.add(`POST ${p}`);
  // Sign-in routes are reached from the POST block only.
  for (const p of apiPaths(read('bridge/signin.ts'))) found.add(`POST ${p}`);
  return [...found].sort();
}

test('every route of the old bridge is listed, and every listed bridge route is in the source', () => {
  assert.deepEqual(bridgeRoutes(), listed('bridge'));
});

test('every GET route of the bridge is marked readOnly, or names what it writes; the GET block itself writes nothing', () => {
  // A "read" that writes a log line or starts a fix is a page that writes when it only looks (docs/LESSONS.md, 2026-11-14).
  for (const r of file.routes.filter((x) => x.owner === 'bridge' && x.method === 'GET'))
    assert.ok(
      r.readOnly === true || (typeof r.writes === 'string' && r.writes.length > 0),
      `GET ${r.path} is not marked readOnly in routes.json. Read the route: if it writes, say what in "writes".`,
    );
  const text = read('bridge/server.ts');
  const block = text.slice(
    text.indexOf('if (req.method === "GET") {'),
    text.indexOf('if (req.method === "POST") {'),
  );
  for (const call of ['ledger.append', 'log(', 'writeFile', 'appendFile', 'sendCommand', 'startRun('])
    assert.ok(
      !block.includes(call),
      `the GET block of bridge/server.ts calls ${call}: a read must not write`,
    );
});

test('no other file of the bridge serves an /api path that is not listed', () => {
  const paths = new Set(file.routes.filter((r) => r.owner === 'bridge').map((r) => r.path));
  for (const f of codeFiles('bridge')) {
    if (f === 'bridge/server.ts' || f === 'bridge/signin.ts' || /\.test\.ts$/.test(f)) continue;
    for (const p of apiPaths(read(f)))
      assert.ok(paths.has(p), `${f} names ${p}, which is not in routes.json`);
  }
});

test('every route of the console server is listed, and every listed console route is in the server', () => {
  // The real server's own route table, with the modules it starts with. No source search is needed here.
  const { routes } = createApp({
    mode: 'MOCK',
    auth: authFor({ mode: 'MOCK' }),
    modules: MODULES,
    hosts: [],
    origins: [],
    store: tempStore('MOCK', MODULES),
    label: 'TEST',
  });
  assert.deepEqual(routes.map(key).sort(), listed('console'));
});

test('a route has one owner, and each owner has its own prefix', () => {
  const keys = file.routes.map(key);
  assert.equal(new Set(keys).size, keys.length, 'a method and path is listed twice');
  for (const r of file.routes) {
    const owner = file.owners[r.owner];
    assert.ok(owner, `${key(r)} has the unknown owner "${r.owner}"`);
    assert.ok(
      r.path.startsWith(owner.prefix),
      `${key(r)} is outside the prefix of ${r.owner} (${owner.prefix})`,
    );
  }
  // Two owners with the same prefix, or one prefix inside another, would give a path two owners.
  const owners = Object.entries(file.owners);
  for (const [a, { prefix }] of owners) {
    for (const [b, other] of owners) {
      if (a !== b) {
        assert.ok(!prefix.startsWith(other.prefix), `the prefix of ${a} (${prefix}) lies inside ${b}'s`);
      }
    }
  }
});

test('the old page forwards only /api, so a console path can never reach the bridge by accident', () => {
  const proxy = read('app/vite.config.mjs').match(/proxy:\s*\{([\s\S]*?)\n\s*\}\s*\}/);
  assert.ok(proxy, 'app/vite.config.mjs no longer has a proxy block. Update this test.');
  const forwarded = [...proxy[1].matchAll(/^\s*"(\/[^"]*)":/gm)].map((m) => m[1]);
  assert.deepEqual(forwarded, ['/api']);
});
