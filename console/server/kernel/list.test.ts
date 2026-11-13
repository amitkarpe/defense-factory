// The list contract (docs/foundation/M1.md, section 5.2), on the 12,000 lines of the test module.
// Each answer is compared with a second, plain way to get it in this file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { error, PAGE, post, server } from '../test/app.ts';
import { KINDS, LINES, LINES_FORMAT, linesList, linesModule, type Line } from '../test/lines.ts';
import { tempStore } from '../test/store.ts';
import { CHANGED, facets, listRoutes, page, select, type ListDef, type Page } from './list.ts';

const BEN = { ...PAGE, 'x-df-person': 'Ben Tan' };
const lab = () => server('MOCK', undefined, undefined, [linesModule]);
type Lab = ReturnType<typeof lab>;
const all = (s: Lab): Line[] =>
  s.store.read.all<Line>('SELECT * FROM lines_entries ORDER BY rowid').map((l) => ({ ...l }));
const get = async (s: Lab, query = ''): Promise<Page<Line>> =>
  (await (await s.call(`/v1/lines/entries${query}`)).json()) as Page<Line>;
const status = async (s: Lab, query: string): Promise<number> =>
  (await s.call(`/v1/lines/entries${query}`)).status;
const ids = (lines: readonly Line[]): string[] => lines.map((l) => l.id);
let keys = 0;
const edit = (s: Lab, id: string, kind: string, rev = 1) =>
  s.call(
    '/v1/lines/commands/edit',
    { ...BEN, 'idempotency-key': `list-test-key-${(keys += 1)}`.padEnd(20, '0') },
    post(JSON.stringify({ input: { id, kind }, rev })),
  );
const exported = (s: Lab, selection: unknown, headers: Record<string, string> = PAGE) =>
  s.call('/v1/lines/entries/export', headers, post(JSON.stringify({ selection })));

/** The plain way: sort with the place in the source as the tie-break, in both directions. */
function expected(lines: Line[], sort: keyof Line, order: 'asc' | 'desc'): Line[] {
  const place = new Map(lines.map((l, i) => [l.id, i]));
  return [...lines].sort((a, b) => {
    if (a[sort] !== b[sort]) return (a[sort] < b[sort] ? -1 : 1) * (order === 'asc' ? 1 : -1);
    return place.get(a.id)! - place.get(b.id)!;
  });
}

test('the pages of a list, joined, are the whole list: every line once, in the default order', async () => {
  const s = lab();
  const joined: Line[] = [];
  let rev = '';
  for (let offset = 0; offset < LINES; offset += 200) {
    const answer = await get(s, `?offset=${offset}&limit=200`);
    assert.equal(answer.total, LINES);
    assert.equal(answer.data.length, 200);
    assert.ok(!Number.isNaN(Date.parse(answer.asOf)));
    rev ||= answer.rev;
    assert.equal(answer.rev, rev, 'one revision for every page');
    joined.push(...answer.data);
  }
  // Newest first. Lines with the same time keep the order of the source.
  assert.deepEqual(ids(joined), ids(expected(all(s), 'at', 'desc')));
  assert.equal(new Set(ids(joined)).size, LINES);
  const tied = joined.findIndex((l, i) => i > 0 && l.at === joined[i - 1].at);
  assert.ok(tied > 0 && joined[tied - 1].id < joined[tied].id, 'the fixture has ties, in the source order');

  // The default page, the last page, and past the end.
  assert.equal((await get(s)).data.length, 100);
  assert.equal((await get(s, `?offset=${LINES - 3}`)).data.length, 3);
  assert.deepEqual(await get(s, `?offset=${LINES}`).then((a) => [a.data.length, a.total]), [0, LINES]);
});

test('the order is total and stable for every sort, in both directions', async () => {
  const s = lab();
  const lines = all(s);
  for (const sort of ['at', 'kind', 'who', 'place'] as const) {
    for (const order of ['asc', 'desc'] as const) {
      const want = ids(expected(lines, sort, order));
      for (const offset of [0, 200, 5990, LINES - 200]) {
        const answer = await get(s, `?sort=${sort}&order=${order}&offset=${offset}&limit=200`);
        assert.deepEqual(ids(answer.data), want.slice(offset, offset + 200), `${sort} ${order} at ${offset}`);
      }
    }
  }
});

test('a filter takes one value or several; filters and the search narrow together', async () => {
  const s = lab();
  const lines = all(s);
  const cases: [string, (l: Line) => boolean][] = [
    ['?kind=export', (l) => l.kind === 'export'],
    ['?kind=scan,patch', (l) => l.kind === 'scan' || l.kind === 'patch'],
    ['?kind=approve&who=Mei%20Lin', (l) => l.kind === 'approve' && l.who === 'Mei Lin'],
    [
      '?who=Ben%20Tan,Console%20server&kind=scan',
      (l) => /^(Ben Tan|Console server)$/.test(l.who) && l.kind === 'scan',
    ],
    ['?q=SRV-07', (l) => l.place === 'srv-07'],
    ['?q=line%20120&kind=patch', (l) => l.text.includes('line 120') && l.kind === 'patch'],
    ['?q=nothing-has-this-text', () => false],
    ['?kind=nope', () => false],
  ];
  for (const [query, keep] of cases) {
    const want = expected(lines.filter(keep), 'place', 'asc');
    const answer = await get(s, `${query}&sort=place&order=asc&limit=200`);
    assert.equal(answer.total, want.length, query);
    assert.deepEqual(ids(answer.data), ids(want.slice(0, 200)), query);
  }
});

test('an unknown filter, sort, order or number is refused, not ignored', async () => {
  const s = lab();
  for (const query of [
    '?colour=red',
    '?sort=text',
    '?order=up',
    '?limit=0',
    '?limit=201',
    '?limit=ten',
    '?limit=1.5',
    '?offset=-1',
    '?offset=1e3',
    '?limit=10&limit=20',
    '?kind=scan&kind=patch',
    '?kind=',
    '?kind=scan,,patch',
    `?q=${'x'.repeat(201)}`,
    `?kind=${Array.from({ length: 51 }, (_, i) => `k${i}`).join(',')}`,
    '?__proto__=1',
    '?constructor=1',
  ]) {
    assert.equal(await status(s, query), 400, query);
  }
  assert.match(await error(await s.call('/v1/lines/entries?colour=red')), /"colour" is not a filter/);
  // A name that is not a plain word is not repeated in the answer.
  assert.match(await error(await s.call('/v1/lines/entries?%3Cscript%3E=1')), /^A key is not a filter/);
  // The limits themselves, and the mode of this server, are fine.
  for (const query of ['?limit=1', '?limit=200', '?offset=0', '?mode=MOCK&kind=scan']) {
    assert.equal(await status(s, query), 200, query);
  }
  // A list with no search refuses a search text; a paging key has no meaning for facets.
  const plain: ListDef<Line> = { ...linesList, search: undefined };
  assert.throws(() => page(plain, s.store.read, { q: ['x'] }), /no search/);
  assert.equal((await s.call('/v1/lines/entries/facets?limit=10')).status, 400);
  assert.equal((await s.call('/v1/lines/entries/facets?sort=at')).status, 400);
});

test('facets: the values and counts that the other filters and the search leave', async () => {
  const s = lab();
  const lines = all(s);
  const count = (rows: Line[], key: 'kind' | 'who') => {
    const counts = new Map<string, number>();
    for (const l of rows) counts.set(l[key], (counts.get(l[key]) ?? 0) + 1);
    return [...counts]
      .map(([value, n]) => ({ value, count: n }))
      .sort((a, b) => (a.value < b.value ? -1 : 1));
  };
  const read = async (query: string) =>
    (await (await s.call(`/v1/lines/entries/facets${query}`)).json()) as ReturnType<typeof facets>;

  const open = await read('');
  assert.deepEqual(open.facets, { kind: count(lines, 'kind'), who: count(lines, 'who') });
  assert.equal(open.total, LINES);
  assert.deepEqual(open.facets.kind.map((f) => f.value).sort(), [...KINDS].sort());

  // With kind=export ticked: the kinds still show every kind (it is what can be ticked next);
  // the people are counted inside the export lines only.
  const narrowed = await read('?kind=export&q=srv-0');
  const searched = lines.filter((l) => l.place.includes('srv-0'));
  assert.deepEqual(narrowed.facets.kind, count(searched, 'kind'));
  assert.deepEqual(
    narrowed.facets.who,
    count(
      searched.filter((l) => l.kind === 'export'),
      'who',
    ),
  );
  assert.equal(narrowed.total, searched.filter((l) => l.kind === 'export').length);
  assert.equal(narrowed.rev, open.rev);
});

test('a filter whose row has several values: one match is enough, and each value is counted once for a row', () => {
  // A line names who wrote it and who approved it. Both find it.
  type Row = { id: string; people: string[] };
  const rows: Row[] = [
    { id: 'a', people: ['Ben Tan'] },
    { id: 'b', people: ['Asha Rao', 'Ben Tan'] },
    { id: 'c', people: ['Asha Rao', 'Asha Rao'] },
    { id: 'd', people: [] },
  ];
  const def: ListDef<Row> = {
    rev: () => 'r1',
    rows: () => rows,
    id: (row) => row.id,
    sorts: { id: (row) => row.id },
    defaultSort: { sort: 'id', order: 'asc' },
    filters: { who: (row) => row.people },
  };
  const read = tempStore().read;
  const found = (who: string): string[] => page(def, read, { who: [who] }).data.map((row) => row.id);
  assert.deepEqual(found('Ben Tan'), ['a', 'b']);
  assert.deepEqual(found('Asha Rao'), ['b', 'c']);
  assert.deepEqual(found('Asha Rao,Ben Tan'), ['a', 'b', 'c']);
  assert.deepEqual(found('Mei Lin'), []);
  // A name with a comma is one value (contract/values.ts).
  rows.push({ id: 'e', people: ['Defense Factory, by itself'] });
  const withComma = { ...def, rev: () => 'r2' };
  const ask = (who: string): string[] => page(withComma, read, { who: [who] }).data.map((row) => row.id);
  assert.deepEqual(ask('Defense Factory\\, by itself'), ['e']);
  assert.deepEqual(ask('Defense Factory\\, by itself,Ben Tan'), ['a', 'b', 'e']);
  assert.deepEqual(ask('Defense Factory, by itself'), [], 'without the mark it is two other values');
  rows.pop();
  assert.deepEqual(facets(def, read, {}).facets.who, [
    { value: 'Asha Rao', count: 2 },
    { value: 'Ben Tan', count: 2 },
  ]);
});

test('the revision stays for a read, and moves with a change; a page after the change has the new rows', async () => {
  const s = lab();
  const before = await get(s, '?kind=export&sort=place&order=asc');
  const changes = s.store.changes();
  for (const query of ['', '?kind=scan', '?q=srv-01', '?sort=who&order=asc&offset=400']) await get(s, query);
  await s.call('/v1/lines/entries/facets');
  assert.equal(s.store.changes(), changes, 'a read writes nothing');
  assert.equal((await get(s)).rev, before.rev);

  // line-00001 is a patch line. It becomes an export line.
  assert.equal((await edit(s, 'line-00001', 'export')).status, 200);
  const after = await get(s, '?kind=export&sort=place&order=asc');
  assert.notEqual(after.rev, before.rev);
  assert.equal(after.total, before.total + 1);
  assert.ok(after.data.some((l) => l.id === 'line-00001' && l.rev === 2));
  // A change by another module moves it too: never too little.
  const note = await s.call(
    '/v1/demo/commands/note',
    { ...BEN, 'idempotency-key': 'list-test-other-module' },
    post(JSON.stringify({ input: { id: 'a', value: 'x' }, rev: 1 })),
  );
  assert.equal(note.status, 200);
  assert.notEqual((await get(s)).rev, after.rev);
});

test('one definition serves two databases, and each gets its own rows', async () => {
  const a = lab();
  const b = lab();
  assert.equal((await get(a)).rev, (await get(b)).rev, 'the two revisions have the same name');
  await get(a, '?kind=export');
  // The same number of changes in both, so the names stay equal, and the rows differ.
  assert.equal((await edit(a, 'line-00001', 'export')).status, 200);
  assert.equal((await edit(b, 'line-00002', 'export')).status, 200);
  const [inA, inB] = [
    await get(a, '?kind=export&limit=200&sort=place&order=asc'),
    await get(b, '?kind=export&limit=200&sort=place&order=asc'),
  ];
  assert.equal(inA.rev, inB.rev);
  assert.equal(
    inA.data.some((l) => l.id === 'line-00001'),
    true,
  );
  assert.equal(
    inA.data.some((l) => l.id === 'line-00002'),
    false,
  );
  assert.equal(
    inB.data.some((l) => l.id === 'line-00002'),
    true,
  );
  assert.equal(
    inB.data.some((l) => l.id === 'line-00001'),
    false,
  );
});

test('a source that changes during the read is read again, and never kept under the wrong revision', () => {
  const read = tempStore('MOCK').read;
  let revision = 1;
  let reads = 0;
  const moving = (moves: number): ListDef<{ id: string }> => ({
    rev: () => String(revision),
    rows: () => {
      reads += 1;
      if (reads <= moves) revision += 1; // a writer got in between
      return [{ id: `at-${revision}` }];
    },
    id: (row) => row.id,
    sorts: { id: (row) => row.id },
    defaultSort: { sort: 'id', order: 'asc' },
    filters: {},
  });
  const once = page(moving(1), read, {});
  assert.deepEqual([once.rev, once.data, reads], ['2', [{ id: 'at-2' }], 2]);
  // It does not try without end.
  reads = 0;
  assert.throws(() => page(moving(99), read, {}), /changing right now/);
  assert.equal(reads, 3);
});

test('a selection by ids: the lines as they are now; a line that is gone refuses it', async () => {
  const s = lab();
  const picked = ['line-11000', 'line-00007', 'line-06000'];
  const answer = await exported(s, { ids: picked });
  assert.equal(answer.status, 200);
  const file = (await answer.json()) as { format: string; lines: Line[]; rev: string };
  assert.equal(file.format, LINES_FORMAT);
  // In the order of the source, whatever the order of the ids.
  assert.deepEqual(ids(file.lines), ['line-00007', 'line-06000', 'line-11000']);
  // The same id twice is one line.
  assert.equal(select(linesList, s.store.read, { ids: ['line-00007', 'line-00007'] }).rows.length, 1);

  const gone = await exported(s, { ids: ['line-00007', 'line-99999'] });
  assert.equal(gone.status, 409);
  assert.equal(await error(gone), CHANGED);
});

test('G13 on the server: "all matching" is tied to a revision. Same count, other lines: refused', async () => {
  const s = lab();
  const seen = await get(s, '?kind=export&q=srv-0');
  const n = seen.total;
  const selection = {
    all: true,
    query: { kind: 'export', q: 'srv-0' },
    except: [seen.data[0].id, seen.data[1].id],
    rev: seen.rev,
  };

  // At the revision that the person saw: every match without the two unticked lines.
  const file = (await (await exported(s, selection)).json()) as { lines: Line[] };
  assert.equal(file.lines.length, n - 2);
  assert.ok(file.lines.every((l) => l.kind === 'export' && l.place.startsWith('srv-0')));
  assert.equal(
    file.lines.some((l) => l.id === seen.data[0].id),
    false,
  );

  // One line leaves the match and another enters it. The count is n again.
  const leaves = seen.data[2];
  const enters = all(s).find((l) => l.kind === 'scan' && l.place.startsWith('srv-0'))!;
  assert.equal((await edit(s, leaves.id, 'scan')).status, 200);
  assert.equal((await edit(s, enters.id, 'export')).status, 200);
  const now = await get(s, '?kind=export&q=srv-0');
  assert.equal(now.total, n, 'the count did not change');
  assert.notEqual(now.rev, seen.rev);

  const refused = await exported(s, selection);
  assert.equal(refused.status, 409);
  assert.equal(await error(refused), CHANGED);
  // With the new revision it is a new selection, and it works.
  assert.equal((await exported(s, { ...selection, except: [], rev: now.rev })).status, 200);
});

test('a selection with a wrong shape is refused, and an export changes nothing', async () => {
  const s = lab();
  const rev = (await get(s)).rev;
  const changes = s.store.changes();
  const wrong: unknown[] = [
    undefined,
    null,
    'all',
    [],
    {},
    { ids: [] },
    { ids: 'line-00001' },
    { ids: [1] },
    { ids: [''] },
    { ids: ['line-00001'], all: true },
    { all: true },
    { all: 'yes', query: {}, except: [], rev },
    { all: true, query: {}, except: [], rev: 7 },
    { all: true, query: {}, except: 'none', rev },
    { all: true, query: 'kind=scan', except: [], rev },
    { all: true, query: { kind: ['scan'] }, except: [], rev },
    { all: true, query: { colour: 'red' }, except: [], rev },
    { all: true, query: { limit: '5' }, except: [], rev },
    { all: true, query: {}, except: [], rev, more: 1 },
  ];
  for (const selection of wrong) {
    assert.equal((await exported(s, selection)).status, 400, JSON.stringify(selection));
  }
  assert.equal((await s.call('/v1/lines/entries/export', PAGE, post('not json'))).status, 400);
  // Everything, as the reader of this Mac.
  const everything = await exported(s, { all: true, query: {}, except: [], rev });
  assert.equal(((await everything.json()) as { lines: Line[] }).lines.length, LINES);
  assert.equal(s.store.changes(), changes);
  // The guards of every POST still come first.
  assert.equal((await s.call('/v1/lines/entries/export', {}, post('{}'))).status, 403);
});

test('a list is registered with its rules: a filter cannot take a name of the contract', () => {
  const kit = { mode: 'MOCK' as const, get: () => {}, query: () => {}, requests: () => [] };
  for (const name of ['limit', 'offset', 'sort', 'order', 'q', 'mode', 'Kind', 'a b']) {
    const def = { ...linesList, filters: { [name]: (l: Line) => l.kind } };
    assert.throws(() => listRoutes(kit, '/v1/lines/x', 'lines.read', def), /cannot be a filter/, name);
  }
  const def = { ...linesList, defaultSort: { sort: 'text', order: 'asc' as const } };
  assert.throws(() => listRoutes(kit, '/v1/lines/x', 'lines.read', def), /default sort/);
});

test('#230: the sort is a total order for numbers, NaN and text together; an empty value is no facet', () => {
  type Row = { id: string; v: string | number; tag: string };
  const rows: Row[] = [
    { id: 'a', v: 'b', tag: 'x' },
    { id: 'b', v: 2, tag: '' },
    { id: 'c', v: Number.NaN, tag: 'x' },
    { id: 'd', v: 'a', tag: '' },
    { id: 'e', v: 1, tag: 'y' },
    { id: 'f', v: Number.NaN, tag: 'y' },
  ];
  const def: ListDef<Row> = {
    rev: () => 'r1',
    rows: () => rows,
    id: (row) => row.id,
    sorts: { v: (row) => row.v },
    defaultSort: { sort: 'v', order: 'asc' },
    filters: { tag: (row) => row.tag },
  };
  const read = tempStore().read;
  const order = (o: 'asc' | 'desc', offset = 0, limit = 6): string[] =>
    page(def, read, { order: [o], offset: [String(offset)], limit: [String(limit)] }).data.map((r) => r.id);
  assert.deepEqual(order('asc'), ['c', 'f', 'e', 'b', 'd', 'a']);
  assert.deepEqual(order('desc'), ['a', 'd', 'b', 'e', 'c', 'f']);
  // Pages of two do not overlap, and together they are the whole list.
  assert.deepEqual(
    [0, 2, 4].flatMap((n) => order('asc', n, 2)),
    order('asc'),
  );
  assert.deepEqual(facets(def, read, {}).facets.tag, [
    { value: 'x', count: 2 },
    { value: 'y', count: 2 },
  ]);
});
