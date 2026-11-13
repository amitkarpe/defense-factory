// The two Refine seams, without a browser: the address of a list page, and the permission question.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDoor } from './door.ts';
import { accessControl, allowed, dataProvider, freshness, listPath, type Meta } from './providers.ts';

const META: Meta = {
  mode: 'MOCK',
  actor: { name: 'Ben Tan', role: 'second' },
  policy: { 'lines.read': ['first', 'second'], 'lines.edit': ['third'] },
  modules: ['lines'],
  people: [],
  signedIn: false,
  followedAt: null,
};

test('a list page is asked for in the list contract', () => {
  const path = listPath({
    resource: '/v1/lines/entries',
    pagination: { currentPage: 3, pageSize: 200 },
    sorters: [{ field: 'at', order: 'desc' }],
    filters: [
      { field: 'q', operator: 'contains', value: 'srv 07' },
      { field: 'kind', operator: 'in', value: ['patch', 'scan'] },
      { field: 'who', operator: 'in', value: [] },
    ],
  });
  assert.equal(path, '/v1/lines/entries?offset=400&limit=200&sort=at&order=desc&q=srv+07&kind=patch%2Cscan');
  assert.equal(listPath({ resource: '/v1/x/y' }), '/v1/x/y?offset=0&limit=100');
  // A name with a comma is one value: the comma inside it is guarded (contract/values.ts).
  const names = { field: 'who', operator: 'in' as const, value: ['Defense Factory, by itself', 'Mei Lin'] };
  assert.equal(
    new URLSearchParams(listPath({ resource: '/v1/x/y', filters: [names] }).split('?')[1]).get('who'),
    'Defense Factory\\, by itself,Mei Lin',
  );
  // What the contract cannot say is an error in the page, not a wrong question to the server.
  assert.throws(() => listPath({ resource: '/x', filters: [{ field: 'kind', operator: 'eq', value: 'a' }] }));
  assert.throws(() =>
    listPath({
      resource: '/x',
      sorters: [
        { field: 'a', order: 'asc' },
        { field: 'b', order: 'asc' },
      ],
    }),
  );
});

test('the data seam goes through the one door, and has no call that the server does not have', async () => {
  const asked: [string, RequestInit][] = [];
  const ask = (async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    return Response.json({ data: [{ id: 'a' }], total: 1, rev: '2.0', asOf: 't' });
  }) as typeof fetch;
  const provider = dataProvider(createDoor({ base: 'http://127.0.0.1:4408', ask }));

  const list = await provider.getList({ resource: '/v1/lines/entries', pagination: { pageSize: 1 } });
  assert.deepEqual(list, { data: [{ id: 'a' }], total: 1, rev: '2.0', asOf: 't' }, 'rev and asOf stay');
  assert.equal(asked[0][0], 'http://127.0.0.1:4408/v1/lines/entries?offset=0&limit=1');

  await provider.custom!({
    url: '/v1/lines/entries/facets',
    method: 'get',
    filters: [{ field: 'kind', operator: 'in', value: ['scan'] }],
  });
  assert.equal(asked[1][0], 'http://127.0.0.1:4408/v1/lines/entries/facets?kind=scan');

  await provider.custom!({ url: '/v1/lines/entries/export', method: 'post', payload: { selection: {} } });
  assert.equal(asked[2][1].method, 'POST');
  assert.equal((asked[2][1].headers as Record<string, string>)['x-df-console'], 'page');
  assert.equal(asked[2][1].body, '{"selection":{}}');

  assert.throws(() => provider.deleteOne({ resource: 'x', id: 1 }), /no such call/);
  await assert.rejects(async () => provider.custom!({ url: '/x', method: 'delete' }), /no such call/);
  assert.equal(asked.length, 3);
});

test('the permission question reads the server’s table, for the person who asks now', async () => {
  assert.equal(allowed(META, 'lines.read'), true);
  assert.equal(allowed(META, 'lines.edit'), false);
  assert.equal(allowed(META, 'lines.unknown'), false, 'an action that is not in the table is never allowed');
  assert.equal(allowed(META, 'constructor'), false);

  let now = META;
  const access = accessControl(async () => now);
  assert.deepEqual(await access.can({ action: 'lines.edit' }), {
    can: false,
    reason: 'Your role may not do this.',
  });
  now = { ...META, actor: { name: 'Mei Lin', role: 'third' } };
  assert.deepEqual(await access.can({ action: 'lines.edit' }), { can: true });
});

test('LIVE: the time of the data is fresh for a minute, then a warning', () => {
  const at = '2026-11-13T13:00:00.000Z';
  const now = Date.parse(at);
  assert.equal(freshness(null, now), 'none');
  assert.equal(freshness(at, now + 59_000), 'fresh');
  assert.equal(freshness(at, now + 61_000), 'stale');
});
