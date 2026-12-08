// Goal P (#593) and Q (#594): verdict, score card, owner and "Seen before" on the Patching and Notice pages. MOCK, sample data. Picking an owner runs
// nothing; the row then says the name.
import { as, expect, findings, shot, test } from './kit.ts';

const PATCHING = {
  servers: [
    {
      server: 'sample-server-a',
      operation: 'Scan',
      at: '2026-11-22T01:00:00Z',
      missing: 1,
      security: 1,
      installed: 5,
      restartPending: 0,
      failed: 0,
    },
  ],
  missing: [
    {
      name: 'sample-openssl',
      version: '3.0.9-1',
      severity: 'Critical',
      security: true,
      cves: ['CVE-2026-0100'],
      servers: ['sample-server-a'],
    },
  ],
  patches: 1,
  set: 'sample-set-review',
  summary: 'Sample.',
  schedule: null,
  due: { at: '2026-11-29T02:00:00Z', overdue: false },
};

test('Review: a patch row and a notice show verdict, score card and owner', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  // A fixed answer: other tests install the sample patches, and this one needs a missing patch.
  await page.route('**/v1/operations/patching', (route) => route.fulfill({ json: PATCHING }));
  // Goal Q (#594): one earlier decision about the row's CVE number.
  const declined = {
    entryId: 'sample-line-7',
    at: '2026-11-20T02:00:00Z',
    who: 'Mei Lin',
    kind: 'declined',
    pkgs: ['sample-openssl'],
    cves: ['CVE-2026-0100'],
    note: '',
  };
  await page.route('**/v1/audit/decided', (route) => route.fulfill({ json: { data: [declined], total: 1 } }));
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  await expect(page.locator('[data-call-filter="needs-review"]')).toContainText('Needs review');
  const row = page.getByRole('listitem').filter({ hasText: 'No owner' }).first();
  await expect(row).toContainText('Confirmed');
  await expect(row).toContainText('Seen before: Declined');
  const explain = row.getByRole('button', { name: /^Explain / });
  const name = (await explain.getAttribute('aria-label'))!;
  await explain.click();
  const drawer = page.getByRole('dialog');
  const review = drawer.locator('[data-part="review"]');
  for (const label of ['Impact:', 'Likelihood:', 'Protection: not known', 'Recoverability:', 'Confidence:'])
    await expect(review).toContainText(label);
  const seen = drawer.locator('[data-part="seen"]');
  await expect(seen).toContainText('Declined: sample-openssl, 20 Nov, by Mei Lin');
  await expect(seen.getByRole('link', { name: 'Open in Audit' })).toHaveAttribute(
    'href',
    '/audit?q=sample-line-7&open=sample-line-7',
  );
  await review.getByRole('combobox').selectOption({ label: 'Mei Lin' });
  await expect(review).toContainText('Owner: Mei Lin');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'review-patching-light');
  await page.keyboard.press('Escape');
  const picked = page.getByRole('listitem').filter({ has: page.getByRole('button', { name }) });
  await expect(picked).toContainText('Owner: Mei Lin');

  // Take the name off again: the shared sample console is left as it was.
  await page.getByRole('button', { name }).click();
  await review.getByRole('combobox').selectOption({ label: 'Nobody' });
  await expect(review).toContainText('Owner: none picked in this console');
  await page.keyboard.press('Escape');

  await page.goto('/notice');
  await as(page, 'Ben Tan');
  await expect(page.getByRole('columnheader', { name: /Review/ })).toBeVisible();
  await page.getByRole('row').filter({ hasText: 'Fixes found' }).first().getByRole('button').first().click();
  const first = page.getByRole('dialog').locator('[data-part="review"]').first();
  await expect(first).toContainText(/Confirmed|Needs review/);
  await expect(first).toContainText('Protection: not known');
  await expect(first).toContainText('Owner: none picked in this console');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'review-notice-light');
});
