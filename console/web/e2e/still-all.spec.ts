// Goal AB (#618): "Is everything I fixed still fixed?" on the Overview. MOCK, sample data: a sample server never changes, so
// "Check all" says every sample proof holds, and nothing is said to be gone. It reads only.
import { as, expect, personFor, test } from './kit.ts';

test('Overview: the card counts the proofs, Check all reads them again, and none is gone', async ({
  page,
  request,
}) => {
  await page.goto('/overview');
  await as(page, await personFor(request, 'operations.still-check-all'));
  const card = page.getByRole('region', { name: 'Is everything I fixed still fixed?' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('last 90 days');
  await page.locator('[data-action="still-check-all"]').click();
  await expect(card).toContainText(/Checked \d+ sample proofs?: all hold\. Sample servers never change\./);
  // A sample server never changes: nothing is "No longer holds".
  await expect(card).not.toContainText('Look at it');
});
