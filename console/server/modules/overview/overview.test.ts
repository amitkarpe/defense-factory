// The Overview adds up what the other modules give. Its numbers must agree with the log they come from.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foldLog } from '../../../../app/src/core/ledger.ts';
import { mockSource } from '../audit/mock.ts';
import { overviewOf } from './index.ts';

test('the overview on the mock log: the tiles, the trend and the bars agree with the log', () => {
  const source = mockSource();
  const o = overviewOf(source, false, 4);
  const entries = foldLog(source.text());
  assert.equal(o.lines, entries.length);
  assert.equal(o.trend.length, 30);
  assert.equal(o.trend.at(-1)?.day, new Date(Date.parse(o.asOf) + 8 * 3600_000).toISOString().slice(0, 10));
  const kind = (k: string) => o.byKind.find((b) => b.kind === k)?.n ?? 0;
  // Each line of the last 30 days is counted once, by its kind; the trend counts the same reads and fixes.
  assert.equal(
    o.trend.reduce((n, p) => n + p.read, 0),
    kind('drop'),
  );
  assert.equal(
    o.trend.reduce((n, p) => n + p.fixed, 0),
    kind('approved') + kind('patched'),
  );
  assert.ok(o.tiles.read.value > 0 && o.tiles.read.value <= kind('drop'));
  assert.equal(o.accounts.length, 5);
  assert.ok(o.accounts.every((a, i) => i === 0 || o.accounts[i - 1].n >= a.n));
  assert.equal(o.tiles.person.value, o.waiting.length);
});

test('LIVE: no sample notices and no sample Estate on the home page; an empty log says so', () => {
  const o = overviewOf({ rev: () => 'empty', text: () => '' }, true, 0);
  assert.equal(o.asOf, '');
  assert.equal(o.lines, 0);
  assert.deepEqual(o.accounts, []);
  assert.deepEqual(o.waiting, []);
  assert.equal(o.tiles.read.value, 0);
});
