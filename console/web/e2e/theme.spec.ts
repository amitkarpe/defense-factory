// #287: a person who chose dark, or whose system is dark, saw a white page first. The look is now set in the page's
// head, before the styles and the bundle load, and before the app root renders. These tests read the class of <html>
// at the very moment the root gets its content, so the fix is proved by the order of the two things, not by a wait.
import type { Page } from '@playwright/test';
import { PAGE, expect, test } from './kit.ts';

type Watched = Window & { __dfLookAtRoot?: boolean };

/** The look the person chose, as the switch in the header saves it, before the page's own scripts run. */
const remember = async (page: Page, look: 'dark' | 'light'): Promise<void> => {
  await page.addInitScript((value) => localStorage.setItem('df-console-look', value), look);
};

/** Records the class of <html> when the app root first gets content: true is dark, false is light. */
const watchRoot = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const read = (): void => {
      const watched = window as Watched;
      if (watched.__dfLookAtRoot !== undefined) return;
      const root = document.getElementById('root');
      if (!root || root.childElementCount === 0) return;
      watched.__dfLookAtRoot = document.documentElement.classList.contains('dark');
    };
    new MutationObserver(read).observe(document, { childList: true, subtree: true });
  });
};

const atRoot = (page: Page): Promise<boolean | undefined> =>
  page.evaluate(() => (window as Watched).__dfLookAtRoot);

test('#287: a person who chose dark has the dark look before the app root renders, also on a light system', async ({
  page,
}) => {
  await remember(page, 'dark');
  await watchRoot(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/lines');
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await atRoot(page), 'the dark class was on the page before the root rendered').toBe(true);
});

test('Goal N: a first visit is light, also on a dark system (the sun or moon switch remembers the choice)', async ({
  page,
}) => {
  await watchRoot(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/lines');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  expect(await atRoot(page), 'no dark class on the page before the root rendered').toBe(false);
});

test('#287: a person who chose light keeps the light look, also on a dark system', async ({ page }) => {
  await remember(page, 'light');
  await watchRoot(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/lines');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  expect(await atRoot(page), 'no dark class on the page before the root rendered').toBe(false);
});

test('#287: the switch in the header still works, and the chosen look is on the page before the next paint', async ({
  page,
}) => {
  await watchRoot(page);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/lines');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem('df-console-look'))).toBe('dark');
  // The next load starts dark, before the bundle and the app root.
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await atRoot(page), 'the dark class was on the page before the root rendered').toBe(true);
});

test('#287: the page declares both looks, and sets the look in its head', async ({ request }) => {
  const html = await (await request.get(`${PAGE}/`)).text();
  expect(html).toMatch(/<meta name="color-scheme" content="light dark"\s*\/?>/);
  const look = html.indexOf('df-console-look');
  expect(look, 'the head reads the chosen look').toBeGreaterThan(-1);
  expect(look, 'the look is set before the app root is in the page').toBeLessThan(
    html.indexOf('<div id="root">'),
  );
});
