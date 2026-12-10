// Goal AC (#624): a person who has never seen the console walks ask, approve and proof from the first screen, using
// only what the screen says. Fresh sample data (playwright.walk.config.ts).
import { expect, note, shot, test } from '../kit.ts';

test('from Start here: ask as one person, approve as another, read the proof', async ({ page }) => {
  await page.goto('/start');
  const trySample = page.getByRole('region', { name: 'Try it now on sample data' });
  await expect(trySample).toContainText('You are nobody yet');
  await shot(page, 'walk-1-start');

  await trySample.locator('[data-action="be-asker"]').click();
  await expect(trySample).toContainText('You are Ben Tan.');

  // The guided way, as the panel says. Every choice starts from the page's own call; a wait needs its reason.
  await page.getByRole('link', { name: /Or take the guided way/ }).click();
  const next = page.locator('[data-action="today-next"]');
  await next.click();
  const reasons = page.getByLabel('Why you wait');
  // The second step is drawn before the fields are counted (there may be none).
  await expect(page.locator('[data-part="stepper"] [data-step="2"]')).toHaveAttribute(
    'data-state',
    'current',
  );
  for (let i = 0, n = await reasons.count(); i < n; i++) await reasons.nth(i).fill('Next window.');
  await next.click();
  await page.locator('[data-action="today-ask"]').click();
  await expect(page.locator('[data-part="today-asked"]')).toContainText('Asked by Ben Tan');
  await shot(page, 'walk-2-asked');

  await page.goto('/start');
  await trySample.locator('[data-action="be-approver"]').click();
  await expect(trySample).toContainText('You are Mei Lin.');
  await page.getByRole('link', { name: /3\. Ask for approval/ }).click();
  const row = page.locator('[role="row"][data-index="0"]');
  await expect(row).toContainText('Install the missing patches');
  await row.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, /Approved\./)).toBeVisible();
  await shot(page, 'walk-3-approved');

  await page.goto('/audit');
  const line = page.getByRole('row').filter({ hasText: 'Asked by Ben Tan. Approved by Mei Lin.' });
  await expect(line.first()).toBeVisible({ timeout: 30_000 });
  await expect(line.first()).toContainText('No real server changes.');
  await shot(page, 'walk-4-proof');
});
