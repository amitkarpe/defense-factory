// Goal I, milestone 3 (#556): a deferral on the Patching page. MOCK (sample answer given by the test; the console is the real MOCK console).
// A person records a wait on a "Defer for now" row; the row says "Deferred until <day> by <person>: <reason>" and keeps its call word and
// the totals; when the evidence changes the row says "Reopened: ..."; a person ends it. Light and dark pictures are compared.
import { createHash } from 'node:crypto';
import { as, expect, findings, shot, test } from './kit.ts';

const QUIET = {
  cve: 'CVE-2026-0101',
  kev: { state: 'not-listed' },
  epss: { state: 'scored', score: 0.002, percentile: 0.1, date: '2026-11-22' },
};
const SOURCE = { readAt: '2026-11-22T01:00:00Z', fromCache: false, ok: true };
const answer = (zlibSeverity: string) => ({
  servers: [
    {
      server: 'sample-server-a',
      operation: 'Scan',
      at: '2026-11-22T01:00:00Z',
      missing: 2,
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
    {
      name: 'sample-zlib',
      version: '1.2.13-1',
      severity: zlibSeverity,
      security: true,
      cves: ['CVE-2026-0101'],
      servers: ['sample-server-a'],
    },
  ],
  intel: [
    {
      cve: 'CVE-2026-0100',
      kev: { state: 'listed', since: '2026-11-01' },
      epss: { state: 'scored', score: 0.5, percentile: 0.9, date: '2026-11-22' },
    },
    QUIET,
  ],
  intelSources: { kev: SOURCE, epss: SOURCE },
  patches: 2,
  set: 'sample-set-deferral',
  summary: 'Sample.',
  schedule: null,
  due: { at: '2026-11-29T02:00:00Z', overdue: false },
});
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

test('Deferral: record, shown on the row, reopened by changed evidence, ended', async ({ page }) => {
  // Tall, so that the pictures show the Missing patches panel with the row.
  await page.setViewportSize({ width: 1280, height: 1500 });
  let sent = answer('Medium');
  await page.route('**/v1/operations/patching', (route) => route.fulfill({ json: sent }));
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  const zlib = page.getByRole('listitem').filter({ hasText: 'sample-zlib' });
  await expect(zlib).toContainText('Defer for now');
  await expect(page.locator('[data-call-filter="patch-now"]')).toContainText('Patch now 1');
  await expect(page.locator('[data-call-filter="defer"]')).toContainText('Defer for now 1');
  await expect(page.locator('[data-call-filter="deferred"]')).toHaveCount(0);

  // Record: the drawer asks why and for how many days; Defer is off until there is a reason.
  await zlib.getByRole('button', { name: /^Explain sample-zlib/ }).click();
  const drawer = page.getByRole('dialog');
  const record = drawer.locator('[data-action="deferral-record"]');
  await expect(record).toBeDisabled();
  await drawer.getByLabel('Why you wait').fill('Maintenance window is next week; no exploit seen.');
  await expect(record).toBeEnabled();
  await record.click();
  await expect(drawer).toHaveCount(0);

  // The row says it, keeps its call word, and the totals do not move.
  await expect(zlib).toContainText(
    /Deferred until \d{4}-\d{2}-\d{2} by Ben Tan: Maintenance window is next week/,
  );
  await expect(zlib).toContainText('Defer for now');
  await expect(page.locator('[data-call-filter="patch-now"]')).toContainText('Patch now 1');
  await expect(page.locator('[data-call-filter="defer"]')).toContainText('Defer for now 1');
  await expect(page.locator('[data-call-filter="deferred"]')).toContainText('Deferred 1');
  await page.locator('[data-call-filter="deferred"]').click();
  await expect(page.getByRole('listitem').filter({ hasText: 'sample-openssl' })).toHaveCount(0);
  await expect(zlib).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'deferral-standing-light');
  const light = sha(await page.screenshot());
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'deferral-standing-dark');
  expect(sha(await page.screenshot())).not.toBe(light);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));

  // The evidence changed (the rating is raised): the row reopens by itself, nothing is written.
  sent = answer('Critical');
  await page.reload();
  await as(page, 'Ben Tan');
  await expect(zlib).toContainText('Reopened: the evidence changed');
  await expect(page.locator('[data-call-filter="reopened"]')).toContainText('Reopened 1');
  await expect(page.locator('[data-call-filter="deferred"]')).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'deferral-reopened-light');

  // A person ends the old deferral; the row is plain again.
  await zlib.getByRole('button', { name: /^Explain sample-zlib/ }).click();
  await page.getByRole('dialog').locator('[data-action="deferral-end"]').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(zlib).not.toContainText('Reopened');
  await expect(zlib).not.toContainText('Deferred until');
  await expect(page.locator('[data-call-filter="reopened"]')).toHaveCount(0);
});
