// Goal 396: a failed or missing rule re-check must not be drawn as a check that ran.
// Synthetic fixtures only. The recorded outcome says the second check did not run; the drawer must not
// recompute a sentence that says Prowler checked again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_DOER } from '../../../../../app/src/core/sample.ts';
import { ruleOutcome, type RuleProof, type RuleRow } from '../../../../../app/src/core/rules.ts';
import { rulesFields } from './proof-rules.ts';

const byLabel = (fields: { label: string; value: string }[]): Record<string, string> =>
  Object.fromEntries(fields.map((field) => [field.label, field.value]));

const row = (after: RuleRow['after'], picked = true): RuleRow => ({
  rule: 's3_bucket_object_versioning',
  title: 'S3 buckets have versioning turned on',
  severity: 'medium',
  resource: 'sample-lab-bucket-a',
  before: 'FAIL',
  after,
  picked,
});

const proof = (more: Partial<RuleProof> = {}): RuleProof => ({
  results: [
    { fix: 'bucket-versioning', resource: 'sample-lab-bucket-a', status: 'fixed', note: '' },
    { fix: 'bucket-versioning', resource: 'sample-lab-bucket-b', status: 'fixed', note: '' },
  ],
  rows: [row('FAIL')],
  startedAt: '2026-11-14T10:00:00.000Z',
  finishedAt: '2026-11-14T10:05:00.000Z',
  approver: 'TEST approval by agent, as Mei Lin (Manager)',
  approval: 'TEST',
  doer: 'Fixed AWS calls of the bridge',
  reviewer: 'Prowler did not check again: the check stopped',
  ...more,
});

const NOT_RUN = '2 fixes on 2 resources made. The second check did not run: check again.';

test('a failed re-check is not drawn as a check that ran', () => {
  const text = byLabel(rulesFields(proof()))['Proof'];
  assert.match(text, /The second check did not run/);
  assert.doesNotMatch(text, /checked again/i);
  assert.doesNotMatch(text, /pass now/);
});

test('a missing reviewer still keeps the recorded not-run outcome (the signed-out shape)', () => {
  const hidden = proof();
  delete (hidden as { reviewer?: string }).reviewer;
  const text = byLabel(rulesFields(hidden, NOT_RUN))['Proof'];
  assert.equal(text, NOT_RUN);
  assert.doesNotMatch(text, /checked again/i);
});

test('an empty result is not read as a successful re-check when the check did not run', () => {
  const text = byLabel(rulesFields(proof({ rows: [] })))['Proof'];
  assert.match(text, /The second check did not run/);
  assert.doesNotMatch(text, /checked again/i);
  assert.doesNotMatch(text, /No failed finding is left/);
});

test('a real re-check and a sample proof keep their own wording', () => {
  const ran = proof({
    rows: [row('PASS')],
    reviewer: 'Prowler, read-only, checked 1 rule again',
  });
  assert.equal(byLabel(rulesFields(ran))['Proof'], ruleOutcome(ran));
  assert.match(ruleOutcome(ran), /Prowler checked again/);

  const sample = proof({
    rows: [row('PASS')],
    doer: SAMPLE_DOER,
    reviewer: 'Sample data. The read-back is invented.',
  });
  assert.equal(byLabel(rulesFields(sample))['Proof'], ruleOutcome(sample));
  assert.match(ruleOutcome(sample), /\(sample\)/);
  assert.match(ruleOutcome(sample), /Checked again/);
  assert.doesNotMatch(ruleOutcome(sample), /Prowler checked again/);
});
