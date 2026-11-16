// The Rules page's facts (docs/foundation/M4.md, slice 3): no check yet, and the old card's sample after its check.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Rules } from '../../../../contract/operations.ts';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { NOT_CHECKED } from './facts.ts';
import { rulesCommands, rulesFacts } from './rules.ts';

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

test('the ask covers the fixes the page ticked, and nothing when none is ticked (row 41)', () => {
  const answer: Rules = {
    installed: true,
    checked: true,
    fresh: true,
    set: 'the set the page read',
    due: { at: '2026-11-20T01:00:00.000Z', overdue: false },
    offers: [
      {
        fix: 'close-inbound',
        label: 'Remove the inbound rules that are open to the whole internet',
        note: '',
        ticked: true,
        targets: ['sample-lab-security-group'],
        rules: ['Security groups do not allow ingress from the internet to any port'],
        severity: 'high',
      },
      {
        fix: 'monitor-server',
        label: 'Turn on detailed monitoring',
        note: '',
        ticked: false,
        targets: ['sample-server-a', 'sample-server-b'],
        rules: ['EC2 instances have detailed monitoring enabled'],
        severity: 'low',
      },
    ],
  };
  const ask = (chosen?: ReadonlySet<string>) =>
    rulesCommands(answer, chosen).find((c) => c.id === 'rule-fix');
  // No choice from the page: the card's own ticks, as the old card first showed them.
  assert.equal(ask()?.title, 'Ask to fix 1 finding');
  assert.deepEqual(ask()?.input, { set: 'the set the page read', fixes: ['close-inbound'] });
  assert.ok(!ask()?.disabled);
  // The third fix costs money: a person ticks it, and its two targets join the ask.
  assert.equal(ask(new Set(['close-inbound', 'monitor-server']))?.title, 'Ask to fix 3 findings');
  assert.deepEqual(ask(new Set(['monitor-server']))?.input, {
    set: 'the set the page read',
    fixes: ['monitor-server'],
  });
  // Nothing ticked: the button stays, disabled, and asks for nothing.
  assert.equal(ask(new Set())?.disabled, true);
});
