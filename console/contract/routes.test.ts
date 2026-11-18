// Safety rule (docs/TESTING.md): The AI path writes nothing. Here: the console door has the routes of routes.json and no others, and a read of the old bridge writes nothing.
// A browser walks the routes that are listed; it cannot find one that is not listed. Run: node --test console/contract/*.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authFor } from '../server/kernel/auth.ts';
import { createApp } from '../server/kernel/http.ts';
import { MODULES } from '../server/modules/index.ts';
import { tempStore } from '../server/test/store.ts';
import { read, readJson } from './source.ts';

const file = readJson<{ routes: { method: string; path: string; owner: string }[] }>(
  'console/contract/routes.json',
);

test('every route of the console server is listed, and every listed console route is in the server', () => {
  const { routes } = createApp({
    mode: 'MOCK',
    auth: authFor({ mode: 'MOCK' }),
    modules: MODULES,
    hosts: [],
    origins: [],
    store: tempStore('MOCK', MODULES),
    label: 'TEST',
  });
  const listed = file.routes.filter((r) => r.owner === 'console').map((r) => `${r.method} ${r.path}`);
  assert.deepEqual(routes.map((r) => `${r.method} ${r.path}`).sort(), listed.sort());
});

test('the GET block of the old bridge writes nothing: a read must not write (docs/LESSONS.md, 2026-11-14)', () => {
  const text = read('bridge/server.ts');
  const block = text.slice(
    text.indexOf('if (req.method === "GET") {'),
    text.indexOf('if (req.method === "POST") {'),
  );
  assert.ok(block.length > 100, 'the GET block is found');
  for (const call of ['ledger.append', 'log(', 'writeFile', 'appendFile', 'sendCommand', 'startRun('])
    assert.ok(!block.includes(call), `the GET block of bridge/server.ts calls ${call}`);
});
