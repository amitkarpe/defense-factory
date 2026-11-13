// G11: the accessibility check on the list and on the detail, light and dark, and at 200% zoom.
// Also here: who uses the console (the MOCK person switch) and a button that the role may not use.
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, loaded, open, personFor, row, selection, SERVER, test } from './kit.ts';

/** Set by a run that wants the pictures for a pull request. */
const SHOTS = process.env.DF_CONSOLE_SHOTS;
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

/** The findings that matter: serious and critical. */
async function findings(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).analyze();
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`);
}
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const look of ['light', 'dark'] as const) {
  test(`G11: no serious finding on the list and on the detail, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await open(page);
    await expect(page.locator('html')).toHaveClass(look === 'dark' ? /dark/ : /^$/);
    // A list with a selection and a ticked filter: more states for the check.
    await row(page, 2).getByRole('checkbox').check();
    await row(page, 4).getByRole('checkbox').check();
    expect(await findings(page)).toEqual([]);
    await shot(page, `list-${look}`);

    await row(page, 3).getByRole('button').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await findings(page)).toEqual([]);
    await shot(page, `detail-${look}`);
    await page.keyboard.press('Escape');

    // The open filter menu.
    await page.locator('[data-filter="who"]').click();
    await expect(page.getByRole('menu')).toBeVisible();
    expect(await findings(page)).toEqual([]);
    await page.keyboard.press('Escape');

    // The two empty states.
    await page.goto('/none');
    await expect(page.getByText('No lines yet')).toBeVisible();
    expect(await findings(page)).toEqual([]);
    expect(await sideways(page)).toBe(0);
  });
}

test('G11: the keyboard focus can be seen on a row', async ({ page }) => {
  await open(page);
  await row(page, 5).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  const outline = await row(page, 6).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');
  await shot(page, 'keyboard-focus');
});

test('G11: at 200% zoom nothing scrolls sideways, and the grid still works', async ({ browser }) => {
  // 200% zoom of a 1280 by 800 window: half as many CSS pixels, each one twice as large.
  const context = await browser.newContext({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await open(page);
  expect(await sideways(page), 'the page does not scroll sideways').toBe(0);
  expect(await findings(page)).toEqual([]);
  // The grid has room for rows, and scrolls inside itself.
  const grid = page.getByRole('grid');
  expect((await grid.boundingBox())!.height).toBeGreaterThan(200);
  await row(page, 1).getByRole('button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await sideways(page)).toBe(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'zoom-200');
  await context.close();
});

test('who uses the console: a button that the role may not use is not shown', async ({ page, request }) => {
  // For this test the page gets a policy table in which the export needs the role of the edit.
  // (The server's own table is not changed. The server decides every request by itself.)
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { policy: Record<string, string[]> };
    meta.policy['lines.export'] = meta.policy['lines.edit'];
    await route.fulfill({ response, json: meta });
  });
  await open(page);
  await row(page, 1).getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  const who = page.locator('[data-part="person"]');
  await expect(who).toContainText('This Mac');
  await expect(page.locator('[data-action="export"]')).toHaveCount(0);

  // A sample person with that role: the server says who it is, and the button shows.
  const person = await personFor(request, 'lines.edit');
  await who.click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${person}`) }).click();
  await expect(who).toContainText(person);
  await loaded(page, 5000);
  // Another person starts with nothing selected: the selection of the person before is not theirs.
  await expect(selection(page)).toContainText('No line selected');
  await row(page, 1).getByRole('checkbox').check();
  await expect(page.locator('[data-action="export"]')).toBeEnabled();

  // Back to nobody: the button goes again.
  await who.click();
  await page.getByRole('menuitemradio', { name: 'Nobody named' }).click();
  await expect(who).toContainText('This Mac');
  await expect(page.locator('[data-action="export"]')).toHaveCount(0);
});

test('a person switch: the page waits for the server, and no request goes out under the new name before', async ({
  page,
  request,
}) => {
  await open(page);
  const who = page.locator('[data-part="person"]');
  const person = await personFor(request, 'lines.export');
  const pick = async (name: string | RegExp) => {
    await who.click();
    await page.getByRole('menuitemradio', { name }).click();
  };
  await row(page, 1).getByRole('checkbox').check();
  await row(page, 2).getByRole('checkbox').check();
  await expect(selection(page)).toContainText('2 lines selected');

  // Every request under the new name, but the one that asks who that is.
  const early: string[] = [];
  page.on('request', (sent) => {
    const path = sent.url().slice(SERVER.length);
    if (sent.headers()['x-df-person'] === person && path !== '/v1/meta') early.push(path);
  });
  // The server's answer for the new person is held back. Until it arrives the page shows no person, no list
  // and no button: nothing can be read or done as one person under the name of the other.
  let hold = true;
  const held: (() => Promise<void>)[] = [];
  await page.route(`${SERVER}/v1/meta`, async (route) => {
    if (hold) held.push(() => route.continue());
    else await route.continue();
  });
  await pick(new RegExp(`^${person}`));
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await expect(page.getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(who).toHaveCount(0);
  await expect(page.getByRole('grid')).toHaveCount(0);
  await expect(page.locator('[data-action]')).toHaveCount(0);
  expect(early).toEqual([]);
  hold = false;
  for (const go of held.splice(0)) await go();
  await expect(who).toContainText(person);
  await loaded(page, 5000);
  expect(early.length).toBeGreaterThan(0);
  // The new person starts with nothing selected.
  await expect(selection(page)).toContainText('No line selected');
  await expect(row(page, 1)).toHaveAttribute('aria-selected', 'false');

  // Back to the first person: the old selection does not return.
  await pick('Nobody named');
  await expect(who).toContainText('This Mac');
  await loaded(page, 5000);
  await expect(selection(page)).toContainText('No line selected');
  await expect(row(page, 1)).toHaveAttribute('aria-selected', 'false');
});

test('the mode shows on every page, and the address keeps the question', async ({ page }) => {
  await page.goto('/lines?kind=patch&sort=who&order=desc&q=srv-1');
  await loaded(page, 5000);
  await expect(page.getByText('Mock · sample data')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('srv-1');
  await expect(page.getByRole('columnheader', { name: 'Who' })).toHaveAttribute('aria-sort', 'descending');
  await expect(page.locator('[data-filter="kind"]')).toContainText('1');
  // Typing in the search changes the address when the typing stops.
  await page.getByRole('searchbox').fill('srv-2');
  await expect(page).toHaveURL(/q=srv-2/);
  await loaded(page, 5000);
  // An address that names nothing known shows the plain list, and asks the server nothing odd.
  await page.goto('/lines?sort=secret&mode=LIVE&limit=5');
  await loaded(page, 5000);
  await expect(page.getByRole('columnheader', { name: 'Time' })).toHaveAttribute('aria-sort', 'descending');
  // An address that is no page.
  await page.goto('/nowhere');
  await expect(page.getByText('This page does not exist')).toBeVisible();
});
