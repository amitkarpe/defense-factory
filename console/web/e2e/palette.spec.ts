// The command palette (docs/foundation/M2.md, decision 5), by keyboard only: ⌘K or Ctrl+K, type, arrows, Enter.
import { expect, findings, open, shot, test } from './kit.ts';

test('the palette: open with the keyboard, narrow, move, go; Escape closes', async ({ page }) => {
  await open(page, '/lines');
  await page.keyboard.press('ControlOrMeta+k');
  const box = page.getByRole('combobox', { name: 'Go to a page or run a command' });
  await expect(box).toBeFocused();
  expect(await findings(page)).toEqual([]);
  await box.fill('peo');
  await shot(page, 'palette');
  await expect(page.getByRole('option')).toHaveText(['Go to People']);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/people$/);
  await expect(box).toBeHidden();

  // The arrows move; Enter takes the active entry.
  await page.keyboard.press('ControlOrMeta+k');
  await box.fill('go to');
  const options = page.getByRole('option');
  const second = (await options.nth(1).textContent()) ?? '';
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(second.replace('Go to ', ''));

  // A command: the look changes. Escape closes with no change.
  await page.keyboard.press('ControlOrMeta+k');
  await box.fill('dark look');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
});
