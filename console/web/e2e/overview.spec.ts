// The Overview (the console's home page) and the polished frame: tiles that lead to their list, the charts, the
// grouped menu and the search bar that opens the palette. Light and dark, with the accessibility check.
import { expect, findings, open, shot, test } from './kit.ts';

for (const look of ['light', 'dark'] as const) {
  test(`Overview: tiles, charts and lists, ${look}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: look });
    await page.goto('/overview');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview');
    await expect(page.getByRole('link', { name: /Notices read, 7 days/ })).toBeVisible();
    await expect(page.getByRole('img', { name: /Notices read and Fix runs per day/ })).toBeVisible();
    // The kinds in the last 30 days: the sample fixes of today may add one (Goal N), so at least the eight of the generated lines.
    await expect
      .poll(() => page.getByRole('region', { name: 'Log lines by kind' }).getByRole('link').count())
      .toBeGreaterThanOrEqual(8);
    await expect(
      page.getByRole('region', { name: 'Accounts that need attention' }).getByRole('link'),
    ).toHaveCount(5);
    expect(await findings(page)).toEqual([]);
    await shot(page, `overview-${look}`);
    await open(page, '/audit');
    await shot(page, `audit-${look}`);
  });
}

test('Overview: a tile leads to its list; the menu has its groups; the search bar opens the palette', async ({
  page,
}) => {
  await page.goto('/overview');
  const nav = page.getByRole('navigation', { name: 'Console' });
  await expect(nav.getByText('Modules', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Declined, 7 days/ }).click();
  await expect(page).toHaveURL(/\/audit\?kind=declined/);
  await page.goto('/overview');
  await page.getByRole('region', { name: 'Accounts that need attention' }).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/estate\?account=Account(\+|%20)\d+&finding=Needs(\+|%20)fix/);
  await expect(page.getByText(/resources?/).first()).toBeVisible();
  await page.locator('[data-part="search"]').click();
  await expect(page.getByRole('combobox', { name: 'Go to a page or run a command' })).toBeFocused();
});
