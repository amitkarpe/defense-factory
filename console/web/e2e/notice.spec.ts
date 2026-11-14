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

// Goal 41, slice 2.2: in LIVE the drawer shows the four answers, the rows handled before and the same notice, as the
// old review card did. The server's mapping is proven in notice.test.ts; here the page's read is answered with the row
// that the server builds from the bridge's answer, so the drawer is read on this Mac with no bridge.
test('Notice: the drawer shows the four answers, the handled rows and the same notice', async ({ page }) => {
  const answer = {
    id: 'lab.csv',
    order: 0,
    state: 'fixes',
    stateText: 'Fixes found',
    items: 6,
    fixes: [],
    servers: 2,
    notHere: [],
    problems: [],
    person: [],
    answers: { fix: 2, hosted: 1, notOurs: 1, person: 1 },
    handled: ['glibc (CVE-2024-1111): handled before on 2026-11-10.'],
    sameAs: 'Read as the same advice as advisory-9.csv (2026-11-01). Its items were checked again.',
  };
  await page.route('**/v1/notice/read', (route) => route.fulfill({ status: 200, json: answer }));
  await open(page, '/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill('cve,package\nCVE-2023-38545,curl');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  // Each answer is one label and its count, as on the pilot page: "🩹 Fix" then "2".
  for (const [label, n] of [
    ['🩹 Fix', '2'],
    ['☁️ Hosted, no action', '1'],
    ['🚫 Not ours', '1'],
    ['🙋 Needs a person', '1'],
  ]) {
    await expect(found.getByText(label, { exact: true }).locator('xpath=..')).toContainText(n);
  }
  await expect(found).toContainText('glibc (CVE-2024-1111): handled before on 2026-11-10.');
  await expect(found).toContainText(
    'Read as the same advice as advisory-9.csv (2026-11-01). Its items were checked again.',
  );
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-answers');
});
