// Pilot mode on the console (Goal 41, milestone 1), in the browser: the old page's pilot test (app/e2e/pilot.spec.ts)
// on the console. The server is the console in MOCK on the example inventory (playwright.pilot.config.ts). The
// second sources and the four answers are proven on the server, in server/modules/notice/pilot.test.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { as, expect, findings, shot, test } from '../kit.ts';

const NOTICE = readFileSync('../../lab/pilot/advisory-pilot-example.csv', 'utf8');
const INVENTORY = readFileSync('../../lab/pilot/pilot-inventory.example.json', 'utf8');
const file = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/inventory.json` : '';

test.afterEach(() => writeFileSync(file, INVENTORY));

test('pilot: the four answers come from the inventory, never an invented server, and nothing can be recorded', async ({
  page,
}) => {
  await page.goto('/notice');
  // The person brings the notices: no invented sample notice is listed.
  await expect(page.getByText('No sample notices here')).toBeVisible();
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('📋 Pilot inventory: 4 servers, 2 register entries.');
  // The person brings the notice as a file, as on the old page (Codex P2 on #279).
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles('../../lab/pilot/advisory-pilot-example.csv');
  await expect(drawer.getByRole('list', { name: 'The files chosen' })).toContainText(
    'advisory-pilot-example.csv',
  );
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  // Needs a person is 3, on purpose: curl is installed and the scanner is silent, and the notice is the only source.
  for (const [label, n] of [
    ['🩹 Fix', '1'],
    ['☁️ Hosted, no action', '1'],
    ['🚫 Not ours', '1'],
    ['🙋 Needs a person', '3'],
  ]) {
    await expect(found.getByText(label, { exact: true }).locator('xpath=..')).toContainText(n);
  }
  await expect(found).toContainText('pilot-db-1: kernel');
  await expect(drawer).not.toContainText('lab-web-1');
  // A notice is only read: there is no button to record it.
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'pilot-read');
});

test('pilot: a file that cannot be read is said, and a notice is refused; a line that is not used is listed', async ({
  page,
}) => {
  writeFileSync(file, '{not json');
  await page.goto('/notice');
  // Signed out, the page gets fixed words: a line of the file can hold a value of the file itself (a path).
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('alert')).toContainText(
    'The pilot inventory file cannot be read. Sign in to see why.',
  );
  await page.keyboard.press('Escape');
  // The person on this Mac picks their name (MOCK: the person switch) and reads why.
  await as(page, 'Ben Tan');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const why =
    'The pilot inventory file cannot be read: The inventory file is not valid JSON. Fix the file and reload.';
  await expect(drawer.getByRole('alert')).toContainText(why);
  await drawer.getByLabel('The notice').fill(NOTICE);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(drawer.getByRole('alert').last()).toContainText(why);
  await expect(drawer.getByRole('region', { name: 'What the reader found' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const odd = JSON.parse(INVENTORY) as { servers: { packages: unknown[] }[] };
  odd.servers[0].packages.push({ name: 'openssl', version: '3.0.9' }, { name: 'bad name', version: '1' });
  writeFileSync(file, JSON.stringify(odd));
  await page.getByRole('button', { name: 'Read a notice' }).click();
  await expect(drawer).toContainText('📋 Pilot inventory: 4 servers, 2 register entries.');
  await drawer.getByText('2 lines of the inventory file were not used').click();
  await expect(drawer).toContainText('pilot-web-1: openssl is listed twice. The first line is used.');
});

test('pilot Sources: one line per cache on this Mac; with none, each is a problem line', async ({ page }) => {
  await page.goto('/sources');
  await expect(page.getByText('Pilot mode: the caches on this Mac.', { exact: false })).toBeVisible();
  await expect(page.locator('[data-part="feed-alas"]')).toHaveAttribute('data-problem', 'true');
  await expect(page.locator('[data-part="feed-alas"]')).toContainText('no cache');
  await expect(page.locator('[data-part="feed-osv"]')).toHaveAttribute('data-problem', 'true');
  await expect(page.locator('[data-part="feed-osv"]')).toContainText(
    'cannot be reached and nothing is cached',
  );
  expect(await findings(page)).toEqual([]);
});
