// The Rules page's facts (docs/foundation/M4.md, slice 3): no check yet, and the old card's sample after its check.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { NOT_CHECKED } from './facts.ts';
import { rulesFacts } from './rules.ts';

test('no rule check yet: "Not checked" on every tile but the due date, and nothing is green', () => {
  const f = rulesFacts({
    installed: true,
    checked: false,
    due: { at: '2026-11-13T01:00:00.000Z', overdue: true },
  });
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.note]),
    [
      ['failed', '—', NOT_CHECKED],
      ['ours', '—', NOT_CHECKED],
      ['pass', '—', NOT_CHECKED],
      ['due', 'Now', 'No check yet'],
    ],
  );
  assert.ok(!f.tiles.some((t) => t.tone === 'ok'));
  assert.ok(f.panels.every((p) => p.rows.length === 0 && p.empty.startsWith('Not checked')));
  assert.match(f.summary, /No rule check yet\./);
});

test('the old card’s sample after its check: counts, fixes on offer, a person looks, the rest', () => {
  const { jobId } = sampleOps.ruleCheck();
  sampleOps.ruleJob(jobId);
  sampleOps.ruleJob(jobId);
  const answer = sampleOps.rules();
  const f = rulesFacts(answer);
  const c = answer.counts!;
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.id, t.value, t.tone]),
    [
      ['failed', String(c.fail), 'danger'],
      ['ours', String(c.ours), 'warn'],
      ['pass', '50', 'plain'],
    ],
  );
  assert.equal(f.panels[0].rows.length, answer.offers!.length);
  assert.ok(f.panels[0].rows.some((r) => r.title && r.badge?.text === 'high'));
  assert.deepEqual(
    f.panels[1].rows.map((r) => r.title),
    ['EBS volumes are encrypted'],
  );
  assert.equal(f.panels[2].rows[0].badge?.tone, 'danger');
});
