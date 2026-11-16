// Goal 396: the Audit drawer for a synthetic failed rule re-check. No AWS and no Prowler.
// The list is fulfilled in the browser. The console server stays in MOCK and is not asked for this log.
import { ruleOutcome, type RuleProof, type RuleRow } from '../../../app/src/core/rules.ts';
import { SAMPLE_DOER } from '../../../app/src/core/sample.ts';
import { expect, open, test } from './kit.ts';

const SERVER = `http://127.0.0.1:${process.env.DF_CONSOLE_SERVER_PORT ?? '4478'}`;
const AUDIT = `${SERVER}/v1/audit/entries`;
const NOT_RUN = '2 fixes on 2 resources made. The second check did not run: check again.';

const row = (after: RuleRow['after']): RuleRow => ({
  rule: 's3_bucket_object_versioning',
  title: 'S3 buckets have versioning turned on',
  severity: 'medium',
  resource: 'sample-lab-bucket-a',
  before: 'FAIL',
  after,
  picked: true,
});

const proof = (more: Partial<RuleProof>): RuleProof => ({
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

test('Audit: a failed rule re-check is not shown as checked again', async ({ page }) => {
  const ran = proof({
    rows: [row('PASS')],
    reviewer: 'Prowler, read-only, checked 1 rule again',
  });
  const sample = proof({
    rows: [row('PASS')],
    doer: SAMPLE_DOER,
    reviewer: 'Sample data. The read-back is invented.',
  });
  const readerRules = proof({ rows: [row('FAIL')] });
  delete (readerRules as { reviewer?: string }).reviewer;
  readerRules.rows[0].title = 'Sign in to read this note.';
  readerRules.rows[0].resource = 'Sign in to read this note.';
  const lines = [
    {
      id: 'l-failed',
      at: '2026-11-14T10:05:00.000Z',
      kind: 'rule-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Rule fixes, the second check did not run',
      outcome: NOT_RUN,
      rules: proof({}),
    },
    {
      id: 'l-reader',
      at: '2026-11-14T10:04:00.000Z',
      kind: 'rule-fix',
      mode: 'MOCK',
      who: 'This Mac',
      what: 'Rule fixes, signed-out shape',
      outcome: NOT_RUN,
      rules: readerRules,
    },
    {
      id: 'l-ran',
      at: '2026-11-14T10:03:00.000Z',
      kind: 'rule-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Rule fixes, the check ran',
      outcome: ruleOutcome(ran),
      rules: ran,
    },
    {
      id: 'l-sample',
      at: '2026-11-14T10:02:00.000Z',
      kind: 'rule-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'HUMAN',
      what: 'Rule fixes, sample',
      outcome: ruleOutcome(sample),
      rules: sample,
    },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: '2026-11-14T10:06:00.000Z' } });
  });
  await open(page, '/audit');
  await expect(page.locator('[data-part="total"]')).toHaveText('4 lines');

  const field = (label: string) =>
    page
      .getByRole('dialog')
      .locator('dt', { hasText: new RegExp(`^${label}$`) })
      .locator('xpath=following-sibling::dd[1]');

  await page.locator('[role="row"][data-row="l-failed"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText(NOT_RUN);
  await expect(page.getByRole('dialog')).not.toContainText(/checked again/i);
  await page.keyboard.press('Escape');

  await page.locator('[role="row"][data-row="l-reader"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText(NOT_RUN);
  await expect(page.getByRole('dialog')).not.toContainText(/checked again/i);
  await expect(field('Finding 1')).toContainText('Sign in to read this note.');
  await page.keyboard.press('Escape');

  await page.locator('[role="row"][data-row="l-ran"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText(ruleOutcome(ran));
  await expect(field('Proof')).toContainText('Prowler checked again');
  await page.keyboard.press('Escape');

  await page.locator('[role="row"][data-row="l-sample"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText(ruleOutcome(sample));
  await expect(field('Proof')).toContainText('(sample)');
  await expect(field('Proof')).toContainText('Checked again');
  await expect(field('Proof')).not.toContainText('Prowler checked again');
});
