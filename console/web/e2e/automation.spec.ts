// The Automation and Fleet pages (docs/foundation/M2.md, slice 1), on the mock server: the old card's sample
// record, a filter by state, the detail, and the fleet settings. Parity with the old routes is proven on the
// server, in automation.test.ts.
import { expect, findings, loaded, open, row, shot, test, tickFilter, total } from './kit.ts';

for (const look of ['light', 'dark'] as const) {
  test(`Automation: the fix types and their record, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await open(page, '/automation');
    await expect(total(page)).toHaveText('5 fix types');
    await expect(row(page, 0)).toContainText('Package update, no restart');
    await expect(row(page, 0)).toContainText('Clean record');
    await expect(row(page, 1)).toContainText('Always waits for Approve');
    expect(await findings(page)).toEqual([]);
    await shot(page, `automation-${look}`);
  });
}

test('Automation: a filter by state, and the detail of a type', async ({ page }) => {
  await open(page, '/automation');
  await tickFilter(page, 'state', 'Earning');
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('3 fix types');
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('Weekly patches, no restart');
  await expect(detail).toContainText('0 of 5 fixes in a row');
  await expect(detail).toContainText('No scanner runs on sample data.');
});

test('Fleet: the batch size and the restart window', async ({ page }) => {
  await open(page, '/fleet');
  await expect(total(page)).toHaveText('2 settings');
  await expect(row(page, 0)).toContainText('Batch size');
  await expect(row(page, 0)).toContainText('at a time');
  await expect(row(page, 1)).toContainText('Restart window');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-light');
});
