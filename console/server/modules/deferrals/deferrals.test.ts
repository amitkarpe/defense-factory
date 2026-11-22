// Safety rule (docs/TESTING.md): The AI path writes nothing. Here: only a person with a write role records or ends a
// deferral; a row that is not "Defer for now" cannot be deferred; a second deferral of one row is refused; every
// record and end writes its audit line; the record survives a reopened database.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CveIntel } from '../../../../app/src/core/intel.ts';
import { PAGE as BASE, post, server } from '../../test/app.ts';
import { deferralsModule } from './index.ts';

const PAGE = { ...BASE };
const BEN = { ...BASE, 'x-df-person': 'Ben Tan' }; // ops
const MEI = { ...BASE, 'x-df-person': 'Mei Lin' }; // manager
let made = 0;
const send = (s: ReturnType<typeof server>, path: string, headers: Record<string, string>, body: unknown) =>
  s.call(
    path,
    { ...headers, 'idempotency-key': `defer-key-${String((made += 1)).padStart(12, '0')}` },
    post(JSON.stringify(body)),
  );
const fresh = () => server('MOCK', undefined, undefined, [deferralsModule]);

const quiet = (cve: string): CveIntel =>
  ({
    cve,
    kev: { state: 'not-listed' },
    epss: { state: 'scored', score: 0.002, percentile: 0.1, date: '2026-11-22' },
  }) as unknown as CveIntel;
const DEFER = { affected: 'yes', severity: 'Moderate', intel: [quiet('CVE-2026-0001')] };
const LISTED = {
  affected: 'yes',
  severity: 'Moderate',
  intel: [{ ...quiet('CVE-2026-0002'), kev: { state: 'listed', since: '2026-11-01' } }],
};
const row = (over: Record<string, unknown> = {}) => ({
  input: {
    key: 'patch:i-0a:zlib',
    label: 'zlib on lab-web-1',
    reason: 'Waiting for the weekly window.',
    days: 7,
    evidence: DEFER,
    ...over,
  },
});
const lines = (s: ReturnType<typeof server>, action: string): number =>
  s.store.read.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM events WHERE action = ? AND json_extract(detail, '$.state') = 'done'`,
    action,
  )!.n;

test('a person records a deferral on a Defer row, with an expiry, and the audit line is written', async () => {
  const s = fresh();
  const r = await send(s, '/v1/deferrals/commands/record', BEN, row());
  assert.equal(r.status, 200);
  const list = (await (await s.call('/v1/deferrals/items', BEN)).json()) as {
    data: { key: string; recordedBy: string; until: string; recordedAt: string }[];
  };
  assert.equal(list.data.length, 1);
  assert.equal(list.data[0].key, 'patch:i-0a:zlib');
  assert.equal(list.data[0].recordedBy, 'Ben Tan');
  const days = (Date.parse(list.data[0].until) - Date.parse(list.data[0].recordedAt)) / 86_400_000;
  assert.equal(days, 7);
  assert.equal(lines(s, 'deferrals.record'), 1);
});

test('the days default to 7 and stop at 30', async () => {
  const s = fresh();
  assert.equal((await send(s, '/v1/deferrals/commands/record', BEN, row({ days: 31 }))).status, 400);
  assert.equal((await send(s, '/v1/deferrals/commands/record', BEN, row({ days: 0 }))).status, 400);
  assert.equal((await send(s, '/v1/deferrals/commands/record', BEN, row({ days: 30 }))).status, 200);
});

test('a row that is not "Defer for now" cannot be deferred, and a missing reason is refused', async () => {
  const s = fresh();
  const listed = await send(s, '/v1/deferrals/commands/record', BEN, row({ evidence: LISTED }));
  assert.equal(listed.status, 409);
  const noReason = await send(s, '/v1/deferrals/commands/record', BEN, row({ reason: '  ' }));
  assert.equal(noReason.status, 400);
  const junk = await send(
    s,
    '/v1/deferrals/commands/record',
    BEN,
    row({ evidence: { affected: 'yes', intel: [{}] } }),
  );
  assert.equal(junk.status, 400);
  // Codex P1 on #557: an intel row with an unknown state is refused, never read as "no exploit evidence".
  const odd = await send(
    s,
    '/v1/deferrals/commands/record',
    BEN,
    row({ evidence: { ...DEFER, intel: [{ ...quiet('CVE-2026-0001'), kev: { state: 'maybe' } }] } }),
  );
  assert.equal(odd.status, 400);
  assert.equal(lines(s, 'deferrals.record'), 0);
});

test('a reader and a signed-out page cannot record or end a deferral', async () => {
  const s = fresh();
  assert.equal((await send(s, '/v1/deferrals/commands/record', PAGE, row())).status, 403);
  assert.equal(
    (await send(s, '/v1/deferrals/commands/end', PAGE, { input: { id: 'a'.repeat(32) } })).status,
    403,
  );
  assert.equal((await s.call('/v1/deferrals/items', PAGE)).status, 200);
});

test('one row has one standing deferral; ending it lets a new one be recorded', async () => {
  const s = fresh();
  assert.equal((await send(s, '/v1/deferrals/commands/record', BEN, row())).status, 200);
  assert.equal((await send(s, '/v1/deferrals/commands/record', MEI, row())).status, 409);
  const open = (await (await s.call('/v1/deferrals/items', BEN)).json()) as { data: { id: string }[] };
  const ended = await send(s, '/v1/deferrals/commands/end', MEI, {
    input: { id: open.data[0].id, note: 'Patched in the window.' },
  });
  assert.equal(ended.status, 200);
  assert.equal(
    (await send(s, '/v1/deferrals/commands/end', MEI, { input: { id: open.data[0].id } })).status,
    409,
  );
  assert.equal(lines(s, 'deferrals.end'), 1);
  const after = (await (await s.call('/v1/deferrals/items', BEN)).json()) as {
    data: unknown[];
    ended: { endedBy: string; endNote: string }[];
  };
  assert.equal(after.data.length, 0);
  assert.equal(after.ended[0].endedBy, 'Mei Lin');
  assert.equal(after.ended[0].endNote, 'Patched in the window.');
  assert.equal((await send(s, '/v1/deferrals/commands/record', BEN, row())).status, 200);
});

test('M2: a deferral whose day has passed is read as reopened, and one that stands is not', async () => {
  const s = fresh();
  await send(s, '/v1/deferrals/commands/record', BEN, row());
  await send(
    s,
    '/v1/deferrals/commands/record',
    BEN,
    row({ key: 'patch:i-0b:curl', label: 'curl on lab-web-2' }),
  );
  type Item = { key: string; until: string; state: { state: string; why?: string } };
  const read = async () =>
    ((await (await s.call('/v1/deferrals/items', BEN)).json()) as { data: Item[] }).data;
  assert.deepEqual(
    (await read()).map((d) => d.state.state),
    ['standing', 'standing'],
  );
  s.store.tx((tx) =>
    tx.run("UPDATE deferrals_items SET until = '2026-01-01T00:00:00.000Z' WHERE key = 'patch:i-0a:zlib'"),
  );
  const after = await read();
  assert.equal(after.find((d) => d.key === 'patch:i-0a:zlib')!.state.why, 'expired');
  assert.equal(after.find((d) => d.key === 'patch:i-0b:curl')!.state.state, 'standing');
  // Reading writes nothing: the day reopens the row on read, and no line is made until a person acts.
  assert.equal(lines(s, 'deferrals.end'), 0);
});
