// Goal D (Issue #172), SAMPLE interim: two invented accounts and one notice run over both. MOCK, no AWS: every
// request stays on this Mac, and the page only reads. A duplicate name in both, an unknown target, a failed target.
import { expect, shot, test } from './kit.ts';

const card = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('region', { name, exact: true });

test('Accounts (SAMPLE): the same name in both accounts stays two findings, counts and Audit lines apart', async ({
  page,
}) => {
  const sent: string[] = [];
  page.on('request', (r) => sent.push(new URL(r.url()).pathname));
  await page.goto('/accounts');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accounts');
  const a = card(page, 'Sample A');
  const b = card(page, 'Sample B');
  await expect(a.getByText('SAMPLE', { exact: true })).toBeVisible();
  await expect(b.getByText('SAMPLE', { exact: true })).toBeVisible();
  await expect(a).toContainText('1 fail · 1 pass');
  await expect(b).toContainText('2 fail · 0 pass');
  // The key starts with the alias; "shared-logs" is in both and each card shows its own key.
  await expect(a.getByText('Sample A|sample-region-1|shared-logs|s3-block-public-access')).toBeVisible();
  await expect(b.getByText('Sample B|sample-region-2|shared-logs|s3-block-public-access')).toBeVisible();
  await expect(a.getByText('Sample B|')).toHaveCount(0);
  await expect(b.getByText('Sample A|')).toHaveCount(0);
  await expect(a.getByRole('list', { name: 'Audit lines of Sample A' })).toContainText(
    'Sample A: 1 failed, 1 passed',
  );
  await expect(b.getByRole('list', { name: 'Audit lines of Sample B' })).not.toContainText('Sample A');
  expect(sent.filter((p) => p.startsWith('/api/'))).toEqual([]);
});

test('Accounts (SAMPLE): an unknown target is "not checked" and does not touch the known one', async ({
  page,
}) => {
  await page.goto('/accounts?targets=Sample%20A,Nope');
  await expect(card(page, 'Sample A')).toContainText('1 fail · 1 pass');
  const nope = card(page, 'Nope');
  await expect(nope.getByText('Not checked', { exact: true })).toBeVisible();
  await expect(nope).toContainText('Unknown target');
  await expect(nope).not.toContainText('fail ·');
  await expect(card(page, 'Sample B')).toHaveCount(0);
});

test('Accounts (SAMPLE): a failed target shows "not checked" (no zero) while the other stays visible', async ({
  page,
}) => {
  await page.goto('/accounts?broken=Sample%20B');
  await expect(card(page, 'Sample A')).toContainText('1 fail · 1 pass');
  const b = card(page, 'Sample B');
  await expect(b.getByText('Not checked', { exact: true })).toBeVisible();
  await expect(b).not.toContainText('fail ·');
  await expect(b).not.toContainText('s3-block-public-access');
  await expect(b.getByRole('list', { name: 'Audit lines of Sample B' })).toContainText('Not checked');
});

// The release pictures (docs/releases/v0.7.0): MOCK, fake data, light and dark; written only when DF_CONSOLE_SHOTS is set.
for (const look of ['light', 'dark'] as const) {
  test(`Accounts (SAMPLE): the release pictures, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await page.goto('/accounts');
    await expect(card(page, 'Sample A')).toContainText('1 fail · 1 pass');
    await expect(card(page, 'Sample B')).toContainText('2 fail · 0 pass');
    await shot(page, `accounts-${look}`);
    await page.goto('/accounts?broken=Sample%20B');
    await expect(card(page, 'Sample B').getByText('Not checked', { exact: true })).toBeVisible();
    await shot(page, `accounts-not-checked-${look}`);
  });
}
