// The People page (docs/foundation/M2.md, slice 2), on the mock server: the sample people, a filter by role,
// the search and the detail. The LIVE file read was proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import { expect, findings, loaded, open, row, shot, test, tickFilter, total } from './kit.ts';

test('People: the sample people, a filter by role, the search and the detail', async ({ page }) => {
  await open(page, '/people');
  await expect(total(page)).toHaveText('4 rows');
  await expect(row(page, 0)).toContainText('Ben Tan');
  await expect(row(page, 0)).toContainText('Executor (doer)');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'people-light');
  await tickFilter(page, 'role', 'Manager');
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('2 rows');
  await page.getByRole('searchbox').fill('mei');
  await expect(page).toHaveURL(/q=mei/);
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('1 row');
  await row(page, 0).getByRole('button').click();
  await expect(page.getByRole('dialog')).toContainText('Mei Lin');
});
