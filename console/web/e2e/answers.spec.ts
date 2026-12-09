// Goal S (#606): a product that needs a person has a card, an owner and a place for an answer. The same product and CVE
// number in another notice show that answer, and one click confirms it. MOCK, sample data: nothing runs and nothing closes.
import { as, expect, findings, shot, test } from './kit.ts';

const open = async (page: import('@playwright/test').Page, file: string) => {
  await page.getByRole('row').filter({ hasText: file }).getByRole('button').first().click();
  return page
    .getByRole('dialog')
    .locator('[data-part="review"]')
    .filter({ hasText: 'kernel (CVE-2026-72053)' });
};

test('Answers: a person answers once, and the repeat line shows it and takes a one-click confirm', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/notice');
  await as(page, 'Ben Tan');

  const first = await open(page, 'lab-advisory.csv');
  await expect(first).toContainText('Needs review');
  await expect(first).toContainText('This update needs a restart window.');
  await expect(first).toContainText('Protection: not known');
  await expect(first).toContainText('Owner: none picked in this console');
  const box = first.locator('[data-part="answer"]');
  await box.getByRole('button', { name: 'Answer this row' }).click();
  await box.getByLabel('Reason').selectOption({ label: 'A fix is planned' });
  await box.getByLabel('One sentence').fill('The restart is booked for the next window.');
  // The form reads the answer back before it is recorded.
  await expect(box).toContainText(
    'It will record: A fix is planned. "The restart is booked for the next window."',
  );
  await box.getByRole('button', { name: 'Record the answer' }).click();
  await expect(box).toContainText("A person's answer: A fix is planned. The restart is booked");
  await expect(box).toContainText('Ben Tan');
  await expect(box).toContainText('The row stays open.');
  // Nothing closes: the verdict is the same.
  await expect(first).toContainText('Needs review');
  await page.keyboard.press('Escape');

  // The same product and CVE number arrive in another file.
  const repeat = await open(page, 'lab-advisory.json');
  const again = repeat.locator('[data-part="answer"]');
  await expect(again).toContainText("A person's answer: A fix is planned.");
  await again.getByRole('button', { name: 'Confirm this answer for 30 days' }).click();
  await expect(again).toContainText('It confirmed an earlier answer.');
  await expect(repeat).toContainText('Needs review');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'answers-light');
});
