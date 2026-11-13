// G10: the whole job with the keyboard only. No click and no mouse move is in this file.
import type { Page } from '@playwright/test';
import { expect, list, loaded, selection, test, total, type Line } from './kit.ts';

/** The index of the grid row that has the focus. It fails when the focus is anywhere else. */
async function focusedRow(page: Page): Promise<number> {
  const index = await page.evaluate(() => {
    const at = document.activeElement as HTMLElement | null;
    return at?.getAttribute('role') === 'row' ? (at.dataset.index ?? null) : null;
  });
  expect(index, 'the focus is on a grid row').not.toBeNull();
  return Number(index);
}
/** Presses Tab (or Shift+Tab) until the focus is on the wanted thing. */
async function tabTo(page: Page, selector: string, key = 'Tab'): Promise<void> {
  for (let press = 0; press < 40; press += 1) {
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`The focus did not reach ${selector}.`);
}

test('G10: open the list, filter, move 250 rows down, select 3, export, open and close a detail', async ({
  page,
  request,
}) => {
  await page.goto('/none');
  // Open the list from the menu, once the menu is there (the page asks the server first).
  await page.locator('nav a[href="/lines"]').waitFor();
  await tabTo(page, 'nav a[href="/lines"]');
  await page.keyboard.press('Enter');
  await loaded(page, 5000);
  await expect(page).toHaveURL(/\/lines$/);

  // Filter: the Kind menu, down to "scan", tick, close.
  const wanted = await list(request, '?kind=scan&limit=1');
  await tabTo(page, '[data-filter="kind"]');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitemcheckbox', { name: /^scan/ })).toBeVisible();
  // The menu moves its focus a moment after the key, so the test waits for each move, as a person does.
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  for (let press = 0; press < 6 && !(await focused()).startsWith('scan'); press += 1) {
    const before = await focused();
    await page.keyboard.press('ArrowDown');
    await expect.poll(focused).not.toBe(before);
  }
  expect(await focused()).toMatch(/^scan/);
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(total(page)).toHaveText(`${wanted.total.toLocaleString('en-SG')} lines`);
  await expect(page).toHaveURL(/kind=scan/);
  await loaded(page, 5000);

  // Into the grid: its one tab stop is the active row.
  await tabTo(page, '[role="row"][data-index]');
  expect(await focusedRow(page)).toBe(0);

  // 250 rows down, with Page Down and the arrow. After every key the focus is still on a row,
  // also while the rows of the next page are loading and are drawn again.
  let at = 0;
  await page.keyboard.press('PageDown');
  const step = await focusedRow(page);
  expect(step).toBeGreaterThan(5);
  at = step;
  while (at + step <= 250) {
    await page.keyboard.press('PageDown');
    at = await focusedRow(page);
  }
  while (at < 250) {
    await page.keyboard.press('ArrowDown');
    at = await focusedRow(page);
  }
  expect(at).toBe(250);
  await loaded(page);
  expect(await focusedRow(page)).toBe(250);
  // Arrow Up and Page Up go back.
  await page.keyboard.press('ArrowUp');
  expect(await focusedRow(page)).toBe(249);
  await page.keyboard.press('PageUp');
  expect(await focusedRow(page)).toBe(249 - step);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('ArrowDown');
  expect(await focusedRow(page)).toBe(250);

  // Select 3: Space on this row, then Shift+Arrow Down twice.
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  expect(await focusedRow(page)).toBe(252);
  await expect(selection(page)).toContainText('3 lines selected');
  const rows = (await list(request, '?kind=scan&offset=250&limit=3')).data;
  for (const [offset, line] of rows.entries()) {
    const row = page.locator(`[role="row"][data-index="${250 + offset}"]`);
    await expect(row).toHaveAttribute('data-row', line.id);
    await expect(row).toHaveAttribute('aria-selected', 'true');
  }
  // Space again takes a row out, and puts it back.
  await page.keyboard.press('Space');
  await expect(selection(page)).toContainText('2 lines selected');
  await page.keyboard.press('Space');
  await expect(selection(page)).toContainText('3 lines selected');

  // Export: back to the button with Shift+Tab, Enter.
  await tabTo(page, '[data-action="export"]', 'Shift+Tab');
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  const parts: Buffer[] = [];
  for await (const part of await download.createReadStream()) parts.push(part as Buffer);
  const file = JSON.parse(Buffer.concat(parts).toString('utf8')) as { lines: Line[] };
  expect(file.lines.map((l) => l.id).sort()).toEqual(rows.map((l) => l.id).sort());

  // Open the detail of the active row and close it. The focus comes back to that row.
  await tabTo(page, '[role="row"][data-index]');
  expect(await focusedRow(page)).toBe(252);
  await page.keyboard.press('Enter');
  const detail = page.getByRole('dialog');
  await expect(detail).toBeVisible();
  await expect(detail).toContainText(rows[2].id);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  // The drawer gives the focus back a moment after it has gone.
  await expect(page.locator('[role="row"][data-index="252"]')).toBeFocused();

  // The view moves far away (as a wheel or a scroll bar does). The row keeps the focus, and the next key
  // starts from it and brings it back in view.
  await page.evaluate(() => (document.querySelector('[role="grid"]')!.scrollTop = 4000 * 40));
  await loaded(page);
  expect(await focusedRow(page)).toBe(252);
  await page.keyboard.press('ArrowDown');
  expect(await focusedRow(page)).toBe(253);
  await loaded(page);
  await expect(page.locator('[role="row"][data-index="253"]')).toBeInViewport();

  // End and Home.
  await page.keyboard.press('End');
  expect(await focusedRow(page)).toBe(wanted.total - 1);
  await loaded(page);
  expect(await focusedRow(page)).toBe(wanted.total - 1);
  await page.keyboard.press('Home');
  expect(await focusedRow(page)).toBe(0);
  await loaded(page);
});
