// Personal saved views use the real HTTP, policy, journal and SQLite boundaries.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SavedView } from '../../../contract/views.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { viewsModule } from './index.ts';

const BEN = { ...PAGE, 'x-df-person': 'Ben Tan' };
const MEI = { ...PAGE, 'x-df-person': 'Mei Lin' };
const LIST = '/v1/views/items?list=%2Fv1%2Faudit%2Fentries';
const input = {
  list: '/v1/audit/entries',
  name: 'Declined, oldest first',
  state: {
    q: 'openssl',
    filters: { who: ['Defense Factory, by itself'], kind: ['declined'] },
    sort: 'at',
    order: 'asc',
    columns: ['at', 'kind', 'what'],
  },
};
let seq = 0;
const send = (
  s: ReturnType<typeof server>,
  action: string,
  body: unknown,
  headers: Record<string, string> = BEN,
  key = `views-test-${String(++seq).padStart(12, '0')}`,
) =>
  s.call(`/v1/views/commands/${action}`, { ...headers, 'idempotency-key': key }, post(JSON.stringify(body)));
const saved = async (r: Response): Promise<SavedView> => {
  assert.equal(r.status, 200, await r.clone().text());
  return ((await r.json()) as { command: { result: SavedView } }).command.result;
};

test('saved views: exact state, owner-scoped reads, duplicate names, repeat-safe save/delete and journal', async () => {
  const s = server('MOCK', undefined, undefined, [viewsModule]);
  const key = 'views-same-request';
  const first = await saved(await send(s, 'save', { input: { ...input, owner: 'Mei Lin' } }, BEN, key));
  assert.equal(first.owner, 'Ben Tan', 'an input owner is ignored');
  assert.deepEqual(first.state, input.state);
  assert.equal(first.revision, 1);
  assert.deepEqual(
    await saved(await send(s, 'save', { input: { ...input, owner: 'Mei Lin' } }, BEN, key)),
    first,
  );
  assert.equal((await send(s, 'save', { input })).status, 409, 'same personal name');
  assert.equal((await send(s, 'save', { input: { ...input, name: input.name.toUpperCase() } })).status, 409);
  assert.equal((await send(s, 'save', { input: { ...input, name: 'different' } }, BEN, key)).status, 409);
  const mine = await (await s.call(LIST, BEN)).json();
  assert.deepEqual(mine, { data: [first], total: 1 });
  assert.deepEqual(await (await s.call(LIST, MEI)).json(), { data: [], total: 0 });
  assert.equal((await send(s, 'delete', { input: { id: first.id }, rev: 1 }, MEI)).status, 404);
  const second = await saved(await send(s, 'save', { input }, MEI));
  assert.notEqual(second.id, first.id, 'another person may use the same view name');
  assert.equal((await send(s, 'delete', { input: { id: first.id }, rev: 0 })).status, 409);
  const body = { input: { id: first.id }, rev: 1 };
  const removed = await send(s, 'delete', body, BEN, 'views-delete-request');
  assert.equal(removed.status, 200);
  assert.deepEqual(
    await (await send(s, 'delete', body, BEN, 'views-delete-request')).json(),
    await removed.json(),
  );
  assert.deepEqual(await (await s.call(LIST, BEN)).json(), { data: [], total: 0 });
  assert.equal(s.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM views_items')!.n, 1);
  assert.equal(s.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM commands')!.n, 3);
  assert.equal(s.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM events')!.n, 3);
});

test('saved views: A guards, reader refusal, malformed input and LIVE refusal leave no change', async () => {
  const s = server('MOCK', undefined, undefined, [viewsModule]);
  assert.equal((await send(s, 'save', { input }, PAGE)).status, 403);
  assert.equal((await send(s, 'save', { input }, { ...BEN, origin: 'http://evil.example' })).status, 403);
  assert.equal((await send(s, 'save', { input }, { ...BEN, host: 'evil.example' })).status, 403);
  assert.equal((await send(s, 'save', { input }, { ...BEN, 'x-df-console': '' })).status, 403);
  for (const changed of [
    { name: ' ' },
    { name: 'x'.repeat(61) },
    { list: 'https://elsewhere' },
    { state: { ...input.state, columns: [] } },
    { state: { ...input.state, order: 'sql' } },
    { state: { ...input.state, filters: { kind: 'declined' } } },
  ]) {
    assert.equal((await send(s, 'save', { input: { ...input, ...changed } })).status, 400);
  }
  assert.equal(s.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM commands')!.n, 0);
  assert.equal(s.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM views_items')!.n, 0);
  const bridge = fakeBridge(person('Ben Tan', 'ops'));
  const live = server('LIVE', bridge.ask, undefined, [viewsModule]);
  assert.equal((await send(live, 'save', { input })).status, 403);
  assert.equal(live.store.read.get<{ n: number }>('SELECT COUNT(*) AS n FROM views_items')!.n, 0);
});
