// The selection, the keys and the address of a grid, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { intentOf } from './keys.ts';
import {
  isNarrowed,
  narrowKey,
  narrowOf,
  nextSort,
  queryKey,
  readQuery,
  toggleFilter,
  writeQuery,
  type Shape,
} from './query.ts';
import { allMatching, count, forServer, isSelected, NONE, tick } from './selection.ts';

const SHAPE: Shape = {
  sorts: ['at', 'kind'],
  filters: ['kind', 'who'],
  defaultSort: { sort: 'at', order: 'desc' },
};

test('saved columns round-trip in the address, ignore unknown ids and do not change the data question', () => {
  const shape = { ...SHAPE, columns: ['at', 'kind', 'who'] };
  const query = readQuery(new URLSearchParams('kind=scan&columns=at,unknown,kind,at'), shape);
  assert.deepEqual(query.columns, ['at', 'kind']);
  assert.deepEqual(readQuery(writeQuery(query, shape), shape), query);
  assert.equal(queryKey(query), queryKey({ ...query, columns: ['who'] }));
  assert.deepEqual(narrowOf(query), { kind: 'scan' });
});

test('selection: some lines by id', () => {
  let s = tick(tick(tick(NONE, 'b'), 'a'), 'c');
  assert.equal(count(s, 500), 3);
  assert.deepEqual(forServer(s), { ids: ['a', 'b', 'c'] });
  s = tick(s, 'b'); // again: it changes side
  assert.equal(isSelected(s, 'b'), false);
  s = tick(s, 'a', true); // already ticked: stays
  assert.deepEqual(forServer(s), { ids: ['a', 'c'] });
  assert.equal(count(NONE, 500), 0);
});

test('selection: all matching, without the unticked ones, tied to its query and revision (G9)', () => {
  let s = allMatching({ kind: 'scan' }, '2.7');
  assert.equal(isSelected(s, 'anything'), true);
  s = tick(tick(s, 'x'), 'y');
  assert.equal(isSelected(s, 'x'), false);
  assert.equal(count(s, 4800), 4798, 'the count shown is the count that the server will give');
  assert.deepEqual(forServer(s), { all: true, query: { kind: 'scan' }, except: ['x', 'y'], rev: '2.7' });
  s = tick(s, 'x'); // ticked again
  assert.equal(count(s, 4800), 4799);
});

test('keys: arrows, Page, Home and End move inside the list; Shift also selects (G10)', () => {
  const key = (name: string, shift = false) => intentOf({ key: name, shift }, 250, 12_000, 20);
  assert.deepEqual(key('ArrowDown'), { kind: 'move', to: 251, extend: false });
  assert.deepEqual(key('ArrowUp', true), { kind: 'move', to: 249, extend: true });
  assert.deepEqual(key('PageDown'), { kind: 'move', to: 269, extend: false });
  assert.deepEqual(key('PageUp'), { kind: 'move', to: 231, extend: false });
  assert.deepEqual(key('Home'), { kind: 'move', to: 0, extend: false });
  assert.deepEqual(key('End'), { kind: 'move', to: 11_999, extend: false });
  assert.deepEqual(key(' '), { kind: 'tick' });
  assert.deepEqual(key('Enter'), { kind: 'open' });
  assert.deepEqual(key('a'), { kind: 'none' });
  // The ends of the list stop a move.
  assert.deepEqual(intentOf({ key: 'ArrowUp', shift: false }, 0, 10, 20), {
    kind: 'move',
    to: 0,
    extend: false,
  });
  assert.deepEqual(intentOf({ key: 'PageDown', shift: false }, 5, 10, 20), {
    kind: 'move',
    to: 9,
    extend: false,
  });
  // An empty list has no key. A name like "constructor" is not a key.
  assert.deepEqual(intentOf({ key: 'ArrowDown', shift: false }, 0, 0, 20), { kind: 'none' });
  assert.deepEqual(intentOf({ key: 'constructor', shift: false }, 0, 10, 20), { kind: 'none' });
});

test('address: read and write give the same query; the plain address is the plain list', () => {
  const plain = readQuery(new URLSearchParams(''), SHAPE);
  assert.deepEqual(plain, { q: '', filters: {}, sort: 'at', order: 'desc' });
  assert.equal(writeQuery(plain, SHAPE).toString(), '');
  assert.equal(isNarrowed(plain), false);

  const params = new URLSearchParams('q=srv-07&kind=scan,patch&who=Mei%20Lin&sort=kind&order=asc');
  const query = readQuery(params, SHAPE);
  assert.deepEqual(query, {
    q: 'srv-07',
    filters: { kind: ['patch', 'scan'], who: ['Mei Lin'] },
    sort: 'kind',
    order: 'asc',
  });
  assert.deepEqual(readQuery(writeQuery(query, SHAPE), SHAPE), query);
  assert.deepEqual(narrowOf(query), { q: 'srv-07', kind: 'patch,scan', who: 'Mei Lin' });
  assert.equal(isNarrowed(query), true);
});

test('address: a name with a comma is one value, in the address and in the question to the server', () => {
  const name = 'Defense Factory, by itself';
  const query = toggleFilter(
    toggleFilter(readQuery(new URLSearchParams(''), SHAPE), 'who', name),
    'who',
    'Ben Tan',
  );
  assert.deepEqual(query.filters.who, ['Ben Tan', name]);
  assert.deepEqual(narrowOf(query), { who: 'Ben Tan,Defense Factory\\, by itself' });
  assert.deepEqual(readQuery(writeQuery(query, SHAPE), SHAPE), query, 'a reload gives the same two values');
});

test('address: a name that the list does not know is never sent on', () => {
  const query = readQuery(
    new URLSearchParams('sort=secret&order=up&limit=9&mode=LIVE&place=x&kind=,'),
    SHAPE,
  );
  assert.deepEqual(query, { q: '', filters: {}, sort: 'at', order: 'desc' });
  // A known sort with a wrong order takes the default order.
  assert.equal(readQuery(new URLSearchParams('sort=kind&order=up'), SHAPE).order, 'desc');
});

test('address: the sort does not change what a selection of "all matching" names', () => {
  const a = readQuery(new URLSearchParams('kind=scan'), SHAPE);
  const b = nextSort(a, 'kind');
  assert.deepEqual([b.sort, b.order], ['kind', 'asc']);
  assert.equal(nextSort(b, 'kind').order, 'desc');
  assert.equal(narrowKey(a), narrowKey(b));
  assert.notEqual(queryKey(a), queryKey(b));

  const c = toggleFilter(a, 'kind', 'patch');
  assert.deepEqual(c.filters, { kind: ['patch', 'scan'] });
  assert.notEqual(narrowKey(a), narrowKey(c));
  assert.deepEqual(toggleFilter(toggleFilter(c, 'kind', 'patch'), 'kind', 'scan').filters, {});
});
