// A signed-out reader sees no path and no raw error, on any GET route of the console (the same bug 4 times: #265,
// #272, #276, #279). One test over the route list (contract/routes.json), in MOCK, twice: the plain sample, and pilot
// mode on an inventory whose problem line carries a path. A route with an id gets an id that does not exist.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { MODULES } from './modules/index.ts';
import { server } from './test/app.ts';
import { tempFolder } from './test/store.ts';

const ROUTES = (
  JSON.parse(readFileSync(new URL('../contract/routes.json', import.meta.url), 'utf8')) as {
    routes: { method: string; path: string; owner: string }[];
  }
).routes.filter((r) => r.owner === 'console' && r.method === 'GET');

/** An absolute path (macOS, Linux, home, Windows) or the raw words of an error (a code, a stack line). */
const LEAKS = [
  /(^|[\s"'(=:])\/(Users|home|private|var|tmp|etc|opt|root)\//,
  /(^|[\s"'(=:])~\//,
  /\b[A-Za-z]:\\\\/,
  /\bE(ACCES|NOENT|PERM|ISDIR|NOTDIR|CONNREFUSED)\b/,
  /\bat \S+ \(.*:\d+:\d+\)/,
  /\b(Type|Syntax|Reference|Range)Error\b/,
];

async function readerSeesNoLeak(setup: string) {
  const s = server('MOCK', undefined, undefined, MODULES);
  for (const { path } of ROUTES) {
    const r = await s.call(path.replace(/:[a-z]+/g, 'no-such-id'));
    const body = await r.text();
    assert.ok(r.status < 500, `${setup}: GET ${path} answered ${r.status}`);
    for (const leak of LEAKS)
      assert.doesNotMatch(body, leak, `${setup}: GET ${path} shows a signed-out reader ${leak}`);
  }
  return s;
}

test('a signed-out reader: no path and no raw error on any console GET route (MOCK)', async () => {
  assert.ok(ROUTES.length > 30, 'the route list is read');
  delete process.env.DF_PILOT_INVENTORY;
  await readerSeesNoLeak('the sample');
});

test('a signed-out reader: the same in pilot mode, with a path in the inventory', async () => {
  const dir = tempFolder();
  const file = join(dir, 'inventory.json');
  const inventory = JSON.parse(
    readFileSync(new URL('../../lab/pilot/pilot-inventory.example.json', import.meta.url), 'utf8'),
  ) as { register: { products: { version?: string }[] } };
  // A version that is a path: the inventory's problem line names it (#279).
  inventory.register.products[0].version = '/Users/example/private/product-build';
  writeFileSync(file, JSON.stringify(inventory));
  Object.assign(process.env, {
    DF_PILOT_INVENTORY: file,
    DF_ALAS_FILE: join(dir, 'updateinfo.xml.gz'),
    DF_OSV_DIR: join(dir, 'osv'),
  });
  try {
    const s = await readerSeesNoLeak('pilot mode');
    // The planted path is really there: a signed-in person reads it (so the check above has something to miss).
    const mine = await s.call('/v1/notice/pilot', { 'x-df-person': encodeURIComponent('Ben Tan') });
    assert.match(await mine.text(), /\/Users\/example\/private/);
  } finally {
    delete process.env.DF_PILOT_INVENTORY;
  }
});
