// Safety rule (docs/TESTING.md): No IDs or secrets in output. Here: a signed-out reader sees no path and no raw error
// when a LIVE bridge or the journal carries one in its words (a bridge failure can name a file on this Mac).
// The MOCK routes are walked by the browser steps (operations.spec.ts, pilot.spec.ts); only the LIVE cases stay here,
// because MOCK never reads a bridge answer or a failed request from the journal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { OperationRow } from '../contract/operations.ts';
import { MODULES } from './modules/index.ts';
import { HIDDEN_ERROR } from './modules/operations/index.ts';
import { fakeBridge, server } from './test/app.ts';

const ROUTES = (
  JSON.parse(readFileSync(new URL('../contract/routes.json', import.meta.url), 'utf8')) as {
    routes: { method: string; path: string; owner: string }[];
  }
).routes.filter((r) => r.owner === 'console' && r.method === 'GET');

/** An absolute path (macOS, Linux, home, Windows) or the raw words of an error (a code, a stack line). */
const LEAKS = [
  // Any absolute path: a slash, a name, a slash again. The console's own links start with /v1/.
  /(^|[\s"'(=:])\/(?!v1\/)[\w.-]+\/[\w.-]/,
  /(^|[\s"'(=:])~\//,
  /\b[A-Za-z]:\\\\/,
  /\bE(ACCES|NOENT|PERM|ISDIR|NOTDIR|CONNREFUSED)\b/,
  /\bat \S+ \(.*:\d+:\d+\)/,
  /\b(Type|Syntax|Reference|Range)Error\b/,
];

/** A failed request in the journal, with a path in its words: a bridge failure can name a file on this Mac. */
function seedFailedRequest(s: ReturnType<typeof server>, words: string): string {
  const action = 'operations.patch-install';
  const id = '5b1c7a2d-9e4f-4c3a-8b6d-1f2e3a4b5c6d';
  s.store.tx((tx) =>
    tx.run(
      `INSERT INTO commands (id, key, body_hash, action, target, input, asked_by, approved_by, state, result, asked_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'failed', ?, ?, ?)`,
      id,
      `seed-${id}`,
      'seed',
      action,
      'sample-server-a',
      '{}',
      'Ben Tan',
      'Mei Lin',
      JSON.stringify({ error: words }),
      '2026-11-14T02:00:00.000Z',
      '2026-11-14T02:00:01.000Z',
    ),
  );
  return `${action.slice('operations.'.length)}.${id}`;
}

test('a signed-out reader: a run or job that ended with a path in its words, on a real id (LIVE)', async () => {
  const ID = '0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40';
  const words = 'Failed: /Library/Application Support/lab/run.json and /Volumes/data/x.log';
  const fb = fakeBridge(() =>
    Response.json({
      state: 'done',
      results: [],
      error: words,
      said: words,
      note: words,
      steps: [],
      rows: [],
    }),
  );
  const s = server('LIVE', fb.ask, undefined, MODULES);
  let seen = 0;
  for (const { path } of ROUTES.filter(
    (r) => r.path.includes(':id') && r.path.startsWith('/v1/operations/'),
  )) {
    const r = await s.call(path.replace(':id', ID));
    const body = await r.text();
    assert.ok(r.status < 500, `GET ${path} answered ${r.status}`);
    for (const leak of LEAKS)
      assert.doesNotMatch(body, leak, `GET ${path} shows a signed-out reader ${leak}`);
    if (r.status === 200) seen++;
  }
  assert.ok(seen >= 5, `the success answer was read on ${seen} routes`);
});

test('a signed-out reader: a failed request keeps its name and time, and hides the words of its error (LIVE)', async () => {
  const words = 'Failed: /Library/Application Support/lab/install.json and /Volumes/data/patch.log';
  const fb = fakeBridge(() => Response.json({ name: 'Ben Tan', role: 'ops' }));
  const s = server('LIVE', fb.ask, undefined, MODULES);
  const id = seedFailedRequest(s, words);

  const list = await s.call('/v1/operations/requests');
  const listBody = await list.text();
  assert.equal(list.status, 200);
  for (const leak of LEAKS) assert.doesNotMatch(listBody, leak, `the requests list shows ${leak}`);
  const row = (JSON.parse(listBody) as { data: OperationRow[] }).data.find((r) => r.id === id);
  assert.equal(row?.state, 'failed', 'the state stays');
  assert.ok(row?.askedAt, 'the time stays');
  assert.equal(row?.said, HIDDEN_ERROR, 'the list hides the words');

  const one = await s.call(`/v1/operations/requests/${id}`);
  const oneBody = await one.text();
  assert.equal(one.status, 200);
  for (const leak of LEAKS) assert.doesNotMatch(oneBody, leak, `one request shows ${leak}`);
  assert.equal((JSON.parse(oneBody) as OperationRow).said, HIDDEN_ERROR, 'one request hides the words');

  // The words are really there: a signed-in person reads them (so the checks above have something to miss).
  const mine = await s.call(`/v1/operations/requests/${id}`, { 'x-df-session': 'ben-token' });
  assert.match(await mine.text(), /\/Library\/Application Support/);
});
