// Pilot mode on the console (Goal 41, milestone 1), in the browser: the old page's pilot test (app/e2e/pilot.spec.ts)
// on the console. The server is the console in MOCK on the example inventory (playwright.pilot.config.ts). The
// second sources and the four answers were proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { as, expect, findings, note, shot, test } from '../kit.ts';

const NOTICE = readFileSync('../../lab/pilot/advisory-pilot-example.csv', 'utf8');
const INVENTORY = readFileSync('../../lab/pilot/pilot-inventory.example.json', 'utf8');
const file = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/inventory.json` : '';
const osvDir = process.env.DF_PILOT_DIR ? `${process.env.DF_PILOT_DIR}/osv` : '';
const FILE_LABEL = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';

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

// The steps below replace unit tests that were deleted (docs/TESTING.md: the proof is E2E). They guard safety rules of
// the pilot reader, which runs the same code as the bridge. Written without a run; the first CI run proves them.

test('pilot: a row that cannot be used is never an all-clear and never a fix: a person reads it', async ({
  page,
}) => {
  // Rule: a notice that cannot be read is never "all clear" (the old validation-g20 and validation tests).
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer
    .getByLabel('The notice')
    .fill('cve,package,fixed_version,severity,title\nCVE-2026-1111,openssl,,High,No fixed version given\n');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.getByText('🙋 Needs a person', { exact: true }).locator('xpath=..')).toContainText('1');
  await expect(found.getByText('🩹 Fix', { exact: true }).locator('xpath=..')).toContainText('0');
});

test('pilot: a mail over 8 MB is refused before it is read', async ({ page }) => {
  // Rule: a file over its limit is refused before its bytes are read (the old mail.test).
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  await page
    .getByRole('dialog')
    .getByLabel(FILE_LABEL)
    .setInputFiles({
      name: 'big.eml',
      mimeType: 'message/rfc822',
      buffer: Buffer.alloc(8 * 1024 * 1024 + 1, 'a'),
    });
  await expect(note(page, 'big.eml: the mail is larger than 8 MB.')).toBeVisible();
});

test('pilot Sources: a cache dated in the future is no source; a fresh one is used', async ({ page }) => {
  // Rule: a feed dated in the future is no source (the old validation119 test). The cache file is planted here and
  // removed at the end, so the other tests see an empty cache.
  const planted = `${osvDir}/CVE-2026-9201.json`;
  mkdirSync(osvDir, { recursive: true });
  try {
    writeFileSync(planted, JSON.stringify({ fetchedAt: new Date().toISOString(), records: [] }));
    await page.goto('/sources');
    await expect(page.locator('[data-part="feed-osv"]')).toContainText('using the');
    const year2099 = new Date('2099-01-01T00:00:00Z');
    utimesSync(planted, year2099, year2099);
    await page.goto('/sources');
    await expect(page.locator('[data-part="feed-osv"]')).toHaveAttribute('data-problem', 'true');
    await expect(page.locator('[data-part="feed-osv"]')).toContainText('nothing is cached');
  } finally {
    rmSync(planted, { force: true });
  }
});
