// Goal P (#593): verdict, score card and owner on the Patching and Notice pages. MOCK, sample data. Picking an owner runs
// nothing; the row then says the name.
import { as, expect, findings, shot, test } from './kit.ts';

test('Review: a patch row and a notice show verdict, score card and owner', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  await expect(page.locator('[data-call-filter="needs-review"]')).toContainText('Needs review');
  const row = page.getByRole('listitem').filter({ hasText: 'No owner' }).first();
  await expect(row).toContainText('Confirmed');
  const explain = row.getByRole('button', { name: /^Explain / });
  const name = (await explain.getAttribute('aria-label'))!;
  await explain.click();
  const drawer = page.getByRole('dialog');
  const review = drawer.locator('[data-part="review"]');
  for (const label of ['Impact:', 'Likelihood:', 'Protection: not known', 'Recoverability:', 'Confidence:'])
    await expect(review).toContainText(label);
  await review.getByRole('combobox').selectOption({ label: 'Mei Lin' });
  await expect(review).toContainText('Owner: Mei Lin');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'review-patching-light');
  await page.keyboard.press('Escape');
  const picked = page.getByRole('listitem').filter({ has: page.getByRole('button', { name }) });
  await expect(picked).toContainText('Owner: Mei Lin');

  // Take the name off again: the shared sample console is left as it was.
  await page.getByRole('button', { name }).click();
  await review.getByRole('combobox').selectOption({ label: 'Nobody' });
  await expect(review).toContainText('Owner: nobody yet');
  await page.keyboard.press('Escape');

  await page.goto('/notice');
  await as(page, 'Ben Tan');
  await expect(page.getByRole('columnheader', { name: /Review/ })).toBeVisible();
  await page.getByRole('row').filter({ hasText: 'Fixes found' }).first().getByRole('button').first().click();
  const first = page.getByRole('dialog').locator('[data-part="review"]').first();
  await expect(first).toContainText(/Confirmed|Needs review/);
  await expect(first).toContainText('Protection: not known');
  await expect(first).toContainText('Owner: nobody yet');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'review-notice-light');
});
