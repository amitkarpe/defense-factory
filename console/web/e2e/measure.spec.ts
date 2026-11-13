// The two speed measures of the acceptance list (docs/foundation/M1.md, section 8), on the production build:
// 12,000 lines, 5 rounds, the median. The time is taken inside the page, from the click until the frame
// with the rows has been painted (the second animation frame after the rows are in the page).
import { expect, loaded, open, test } from './kit.ts';

const ROUNDS = 5;
const FIRST_ROW_MS = 300;
const FILTER_MS = 250;
const median = (times: number[]): number => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

test('measure: the first row after a menu click', async ({ page }) => {
  const times: number[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    await page.goto('/none');
    await expect(page.getByText('No lines yet')).toBeVisible();
    times.push(
      await page.evaluate(
        () =>
          new Promise<number>((done) => {
            const start = performance.now();
            const seen = new MutationObserver(() => {
              if (!document.querySelector('[data-index][data-state="ready"]')) return;
              seen.disconnect();
              requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - start)));
            });
            seen.observe(document.body, { childList: true, subtree: true, attributes: true });
            document.querySelector<HTMLElement>('nav a[href="/lines"]')!.click();
          }),
      ),
    );
  }
  const result = Math.round(median(times));
  console.log(
    `MEASURE first row after a menu click: median ${result} ms of ${times.map(Math.round).join(', ')}`,
  );
  expect(result).toBeLessThanOrEqual(FIRST_ROW_MS);
});

test('measure: a filter', async ({ page }) => {
  await open(page);
  const times: number[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    await page.locator('[data-filter="kind"]').click();
    await expect(page.getByRole('menuitemcheckbox', { name: /^export/ })).toBeVisible();
    times.push(
      await page.evaluate(
        () =>
          new Promise<number>((done) => {
            const start = performance.now();
            const seen = new MutationObserver(() => {
              const first = document.querySelector('[data-index="0"][data-state="ready"]');
              if (first?.querySelector('[aria-colindex="4"]')?.textContent !== 'export') return;
              if (document.querySelector('[role="grid"]')?.getAttribute('aria-busy') === 'true') return;
              seen.disconnect();
              requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - start)));
            });
            seen.observe(document.body, {
              childList: true,
              subtree: true,
              attributes: true,
              characterData: true,
            });
            const items = [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')];
            items.find((item) => item.textContent?.startsWith('export'))!.click();
          }),
      ),
    );
    // Back to the whole list for the next round.
    await page.getByRole('menuitemcheckbox', { name: /^export/ }).click();
    await page.keyboard.press('Escape');
    await loaded(page, 5000);
    await expect(page.locator('[data-part="total"]')).toHaveText('12,000 lines');
  }
  const result = Math.round(median(times));
  console.log(`MEASURE filter: median ${result} ms of ${times.map(Math.round).join(', ')}`);
  expect(result).toBeLessThanOrEqual(FILTER_MS);
});
