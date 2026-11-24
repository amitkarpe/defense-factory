// G11: the accessibility check on the list and on the detail, light and dark, and at 200% zoom.
// Also here: who uses the console (the MOCK person switch) and a button that the role may not use.
import type { Page } from '@playwright/test';
import { expect, findings, loaded, open, personFor, row, selection, SERVER, shot, test } from './kit.ts';

const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const look of ['light', 'dark'] as const) {
  test(`G11: no serious finding on the list and on the detail, ${look}`, async ({ page }) => {
    // Light is the first look (Goal N): dark is chosen, as the switch in the header saves it.
    await page.emulateMedia({ colorScheme: look });
    await page.addInitScript((value) => localStorage.setItem('df-console-look', value), look);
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

test('on a phone the pages sit behind one menu button (#253)', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await open(page);
  const nav = page.getByRole('navigation', { name: 'Console' });
  // The page links are not stacked over the page: the menu bar is one line high.
  await expect(nav.getByRole('link')).toHaveCount(0);
  expect((await nav.boundingBox())!.height).toBeLessThan(80);
  const menu = nav.getByRole('button', { name: 'Pages' });
  await menu.click();
  // Every page is a choice, the one on screen ticked; a choice goes to its page.
  const list = page.getByRole('menu', { name: 'Pages' });
  await expect(list).toBeVisible();
  await expect(list.getByRole('menuitemradio', { name: 'Lines' })).toBeChecked();
  await expect(list.getByRole('menuitemradio')).toHaveCount(await page.locator('nav a').count());
  await list.getByRole('menuitemradio', { name: 'Empty list' }).click();
  await expect(page).toHaveURL(/\/none$/);
  await expect(page.getByText('No lines yet')).toBeVisible();
  expect(await sideways(page)).toBe(0);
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

test('a person switch loads the page again, and every request after it goes out as the new person', async ({
  page,
  request,
}) => {
  await open(page);
  const who = page.locator('[data-part="person"]');
  const person = await personFor(request, 'lines.export');
  await row(page, 1).getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');

  // The name on every request of the page that the switch loads.
  let again = false;
  const names: (string | undefined)[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) again = true;
  });
  page.on('request', (sent) => {
    if (again && sent.url().startsWith(SERVER) && sent.method() !== 'OPTIONS')
      names.push(sent.headers()['x-df-person']);
  });
  await who.click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${person}`) }).click();
  await expect(who).toContainText(person);
  await loaded(page, 5000);
  await expect(selection(page)).toContainText('No line selected');
  expect(names.length).toBeGreaterThan(1);
  expect([...new Set(names)]).toEqual([person]);
});

test('a browser that blocks the storage of the tab: the console starts as nobody', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get: () => {
        throw new DOMException('Blocked.', 'SecurityError');
      },
    });
  });
  await open(page);
  const read = (): string => {
    try {
      return String(sessionStorage.length);
    } catch {
      return 'blocked';
    }
  };
  expect(await page.evaluate(read)).toBe('blocked');
  await expect(page.locator('[data-part="person"]')).toContainText('This Mac');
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
