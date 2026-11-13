// The Costs page's facts (docs/foundation/M4.md, slice 4): no check yet, and the old card's sample after its check.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { costsFacts } from './costs.ts';
import { NOT_CHECKED } from './facts.ts';

test('no cost check yet: "Not checked" on every amount, and nothing is green', () => {
  const f = costsFacts({ checked: false, due: { at: '2026-11-13T01:00:00.000Z', overdue: true } });
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.note]),
    [
      ['total', '—', NOT_CHECKED],
      ['mine', '—', NOT_CHECKED],
      ['others', '—', NOT_CHECKED],
      ['due', 'Now', 'No check yet'],
    ],
  );
  assert.ok(!f.tiles.some((t) => t.tone === 'ok'));
  assert.ok(f.panels.every((p) => p.rows.length === 0 && p.empty.startsWith('Not checked')));
});

test('the old card’s sample after its check: the totals, this project’s leftovers, the list for the owner', () => {
  sampleOps.costCheck();
  const answer = sampleOps.costs();
  const f = costsFacts(answer);
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.id, t.value]),
    [
      ['total', `USD ${answer.total!.toFixed(2)}`],
      ['mine', `USD ${answer.mineTotal!.toFixed(2)}`],
      ['others', `USD ${answer.othersTotal!.toFixed(2)}`],
    ],
  );
  assert.deepEqual(
    f.panels[0].rows.map((r) => r.title),
    answer.mine!.map((w) => w.name),
  );
  assert.deepEqual(
    f.panels[2].rows.map((r) => r.title),
    answer.others!.map((w) => w.name),
  );
  assert.equal(f.panels[1].rows.length, 4);
});
