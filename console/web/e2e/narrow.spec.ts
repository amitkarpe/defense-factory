// #284: every console page on a phone (390 by 844), and the accessibility check on every page in both looks.
// The page list comes from the console's own menu, so a new page is covered without editing this file.
import type { Page } from '@playwright/test';
import { expect, findings, test } from './kit.ts';

const PHONE = { width: 390, height: 844 };

/** The real console pages: the links of the menu on the Overview (on a phone they sit behind the Pages button,
 * but they are still in the page). The page builds its menu, so this waits for it: a list that came too early
 * would check nothing. */
async function consolePages(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/overview');
  const links = page.locator('nav[aria-label="Console"] a');
  await expect(links.first()).toBeVisible();
  const hrefs = await links.evaluateAll((found) =>
    found.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
  );
  return [...new Set(hrefs)];
}

/** A page that is not in the menu, written here with its reason. */
const ALSO: { path: string; reason: string }[] = [];

/** Every page that this file checks. */
async function everyPage(page: Page): Promise<string[]> {
  const pages = [...(await consolePages(page)), ...ALSO.map((also) => also.path)];
  expect(pages.length, 'the console menu offers pages').toBeGreaterThan(0);
  return pages;
}

/** The console pages that must be in the list. */
const REAL = [
  '/overview',
  '/notice',
  '/sources',
  '/approvals',
  '/patching',
  '/images',
  '/rules',
  '/containers',
  '/functions',
  '/costs',
  '/automation',
  '/fleet',
  '/requests',
  '/audit',
  '/estate',
  '/people',
];

/** How far the page scrolls sideways: 0 or less means it does not. */
const sideways = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The names and labels that are cut: the text is wider than the box that holds it. A grid cell is cut on
 * purpose (it opens a detail), so it is out of scope. One pixel of rounding is allowed. */
function cut(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const what = 'h1, h2, h3, h4, h5, h6, a, button, [data-part="badge"], [class~="truncate"]';
    const cut: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(what)) {
      if (el.closest('[role="grid"]') || !el.getClientRects().length) continue;
      const over = el.scrollWidth - el.clientWidth;
      if (over <= 1) continue;
      const part = el.dataset.part ? `[data-part="${el.dataset.part}"]` : '';
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 70);
      cut.push(
        `${el.tagName.toLowerCase()}${part} "${text}" is cut: scrollWidth ${el.scrollWidth}, clientWidth ${el.clientWidth}`,
      );
    }
    return cut;
  });
}

/** Opens a page on the phone, with its title and its data on screen. */
async function openOnPhone(page: Page, path: string): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

test('every console page on a phone: nothing scrolls sideways and no name is cut', async ({ page }) => {
  test.setTimeout(180_000);
  const pages = await everyPage(page);
  for (const path of pages) {
    await openOnPhone(page, path);
    expect(await sideways(page), `${path}: the page scrolls sideways`).toBeLessThanOrEqual(0);
    expect(await cut(page), `${path}: a name or a label is cut`).toEqual([]);
  }
});

for (const look of ['light', 'dark'] as const) {
  test(`every console page has no serious accessibility finding, ${look}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: look });
    const pages = await everyPage(page);
    for (const path of pages) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await findings(page), `${path} (${look})`).toEqual([]);
    }
  });
}

test('the page list holds every console page', async ({ page }) => {
  const pages = await everyPage(page);
  expect(
    REAL.filter((path) => !pages.includes(path)),
    'pages missing from the list',
  ).toEqual([]);
});
