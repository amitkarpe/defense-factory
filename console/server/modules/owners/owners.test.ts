// Safety rule (docs/TESTING.md): only a person with a write role picks an owner, and only a name on the people list; the
// pick writes its audit line and approves nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE, post, server } from '../../test/app.ts';
import { ownersModule } from './index.ts';

const BEN = { ...PAGE, 'x-df-person': 'Ben Tan' };
let made = 0;
const send = (s: ReturnType<typeof server>, headers: Record<string, string>, input: unknown) =>
  s.call(
    '/v1/owners/commands/set',
    { ...headers, 'idempotency-key': `owner-key-${String((made += 1)).padStart(12, '0')}` },
    post(JSON.stringify({ input })),
  );
const items = async (s: ReturnType<typeof server>) =>
  ((await (await s.call('/v1/owners/items', BEN)).json()) as { data: { owner: string; setBy: string }[] })
    .data;
const done = (s: ReturnType<typeof server>): number =>
  s.store.read.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM events WHERE action = 'owners.set' AND json_extract(detail, '$.state') = 'done'`,
  )!.n;
const row = (owner: unknown) => ({ key: 'patch:zlib@1.2', label: 'zlib 1.2', owner });

test('a person picks an owner from the people list, changes it and takes it off', async () => {
  const s = server('MOCK', undefined, undefined, [ownersModule]);
  assert.equal((await send(s, BEN, row('Mei Lin'))).status, 200);
  assert.deepEqual(
    (await items(s)).map((o) => [o.owner, o.setBy]),
    [['Mei Lin', 'Ben Tan']],
  );
  assert.equal(done(s), 1);
  await send(s, BEN, row('Dev Kumar'));
  assert.deepEqual(
    (await items(s)).map((o) => o.owner),
    ['Dev Kumar'],
  );
  await send(s, BEN, row(''));
  assert.deepEqual(await items(s), []);
});

test('a reader, a name that is not on the list and a bad row set nothing', async () => {
  const s = server('MOCK', undefined, undefined, [ownersModule]);
  assert.equal((await send(s, PAGE, row('Mei Lin'))).status, 403);
  await send(s, BEN, row('Nobody Known'));
  assert.equal((await send(s, BEN, row(7))).status, 400);
  assert.equal((await send(s, BEN, { ...row('Mei Lin'), key: 'not a key' })).status, 400);
  assert.deepEqual(await items(s), []);
  assert.equal(done(s), 0);
});
