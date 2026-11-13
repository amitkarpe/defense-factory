// Moved Goal 39 estate/import acceptance cases, adapted to the console's list and read-only kit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed, TYPES } from './seed.ts';
import { parseImport, compareImport } from './import.ts';
import { estateModule } from './index.ts';
import { server, PAGE, post, fakeBridge, person } from '../../test/app.ts';

test('Goal 39 seed: 10,600 resources, 10,000 S3 and 1,000 S3 per account; stable pages and facets', async () => {
  // The old Goal 39 server is retired (M2); the first page is the seed in name order, as that server gave it.
  const rows = seed();
  assert.equal(rows.length, 10600);
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  const expected = [...rows].sort(byName).slice(0, 100);
  const s = server('MOCK', undefined, undefined, [estateModule]);
  const ask = async (q = '') => await (await s.call('/v1/estate/resources' + q)).json();
  const first = await ask('?limit=100');
  assert.deepEqual(first.data, JSON.parse(JSON.stringify(expected)));
  assert.equal(first.total, 10600);
  assert.equal((await ask('?type=S3')).total, 10000);
  assert.equal((await ask('?account=Account+01&type=S3')).total, 1000);
  const next = await ask('?offset=100&limit=100');
  assert.equal(new Set([...first.data, ...next.data].map((r: { id: string }) => r.id)).size, 200);
  assert.equal((await ask('?q=%27+OR+1%3D1')).total, 0);
  for (const q of ['limit=1000', 'offset=-1', 'sort=name;DROP', 'order=oops', 'mode=oops'])
    assert.equal((await s.call('/v1/estate/resources?' + q)).status, 400);
  const f = await (await s.call('/v1/estate/resources/facets')).json();
  assert.equal(f.facets.account.length, 10);
  assert.deepEqual(
    f.facets.type.map((r: { value: string }) => r.value),
    Object.keys(TYPES).sort(),
  );
});
test('Goal 39 CSV mapping, quoted names, duplicates, gone scope and validation; no writes', () => {
  const rows = seed();
  const csv =
    'Bucket name,Account name,Resource type\r\nmock-1-s3-0002,Account 01,S3\r\n"new,bucket",Account 01,S3\r\nmock-1-s3-0002,Account 01,S3';
  const parsed = parseImport(csv);
  assert.deepEqual(parsed.mapping, { account: 1, type: 2, name: 0 });
  const result = compareImport(rows, csv, parsed.mapping);
  assert.deepEqual(
    [result.known, result.new, result.gone, result.duplicates, result.proposals.length],
    [1, 1, 999, 1, 1],
  );
  assert.equal(rows.length, 10600);
  for (const text of [
    'x'.repeat(1024 * 1024 + 1),
    'a,b,c\n"unclosed,b,c',
    'a,b,c\n1,2',
    'account,type,name\nAccount 01,S3,arn:bad',
  ])
    assert.throws(() => compareImport(rows, text, { account: 0, type: 1, name: 2 }));
  assert.throws(() => compareImport(rows, csv, { account: 0, type: 0, name: 0 }));
  const registry = TYPES as Record<string, number>;
  registry.RDS = 1;
  try {
    assert.equal(
      compareImport(seed(), 'account,type,name\nAccount 01,RDS,mock-1-rds-0001', {
        account: 0,
        type: 1,
        name: 2,
      }).known,
      1,
    );
  } finally {
    delete registry.RDS;
  }
});
test('A/D: each Estate route is read-only, LIVE locked, guarded by host/origin/JSON and mode', async () => {
  const s = server('MOCK', undefined, undefined, [estateModule]);
  const before = s.store.changes();
  const body = post(
    JSON.stringify({
      csv: 'account,type,name\nAccount 01,S3,new',
      mapping: { account: 0, type: 1, name: 2 },
    }),
  );
  assert.equal((await s.call('/v1/estate/compare', PAGE, body)).status, 200);
  assert.equal(s.store.changes(), before);
  for (const path of ['/v1/estate/resources', '/v1/estate/resources/facets', '/v1/estate/compare']) {
    const init = path.endsWith('compare') ? body : {};
    for (const headers of [
      { ...PAGE, host: 'evil.example' },
      { ...PAGE, origin: 'http://evil.example' },
    ])
      assert.equal((await s.call(path, headers, init)).status, 403);
    const live = server('LIVE', fakeBridge(person('Ben Tan', 'ops')).ask, undefined, [estateModule]);
    assert.equal((await live.call(path, PAGE, init)).status, 403);
    assert.equal((await s.call(path + '?mode=LIVE', PAGE, init)).status, 400);
  }
  assert.equal((await s.call('/v1/estate/compare', {}, body)).status, 403);
  assert.equal(
    (await s.call('/v1/estate/compare', { ...PAGE, 'content-type': 'text/plain' }, body)).status,
    415,
  );
});
test('Goal 39: a sub-1-MiB CSV survives JSON quote expansion at HTTP boundary', async () => {
  const s = server('MOCK', undefined, undefined, [estateModule]);
  const csv = 'account,type,name\n' + ('"' + '""'.repeat(400) + '",S3,new\n').repeat(1200);
  const body = JSON.stringify({ csv });
  assert.ok(Buffer.byteLength(csv) <= 1024 * 1024);
  assert.ok(Buffer.byteLength(body) > 1100000);
  assert.equal((await s.call('/v1/estate/compare', PAGE, post(body))).status, 200);
  assert.equal(
    (await s.call('/v1/estate/compare', PAGE, post(JSON.stringify({ csv: 'x'.repeat(1024 * 1024 + 1) }))))
      .status,
    400,
  );
});
