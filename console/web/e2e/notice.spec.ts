// The Notice page (docs/foundation/M2.md, slice 4), on the mock server: the sample notices, the detail of one,
// and a pasted notice read in the drawer. The equality with the old page is proven on the server, in notice.test.ts.
import { expect, findings, open, row, shot, test, total } from './kit.ts';

test('Notice: the sample notices, the detail, and a pasted notice', async ({ page }) => {
  await open(page, '/notice');
  await expect(total(page)).toHaveText(/\d+ notices/);
  await expect(row(page, 0)).toContainText('advisory-sample.csv');
  await expect(row(page, 0)).toContainText('Fixes found');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-light');
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('openssl → 3.0.7');
  await shot(page, 'notice-detail');
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();

  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  // Pilot mode is off without DF_PILOT_INVENTORY: no pilot words, and the record button is there.
  await expect(drawer).not.toContainText('Pilot inventory');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toContainText('Fixes found');
  await expect(drawer).toContainText('curl → 8.4.0');
  // The mouse leaves the button, so that axe reads its colours and not its hover.
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-read');
  // A text notice goes to a person, as on the old page with sample data. A change of the text clears the old answer.
  await drawer.getByLabel('The notice').fill('Please patch curl on every server.');
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toBeHidden();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer).toContainText('A person reads it');
});
