// Start here (Goal N, #577): five whole-card links with an icon, a hover tip and a live line; no serious finding.
import { expect, findings, shot, test } from './kit.ts';

test('Start here: five cards, each one link with a tip, live counts, and a click opens the page', async ({
  page,
}) => {
  await page.goto('/start');
  const cards = page.locator('[data-part="start-card"]');
  await expect(cards).toHaveCount(5);
  await expect(cards.nth(0)).toHaveAttribute('href', '/notice');
  await expect(cards.nth(3)).toHaveAttribute('href', '/audit');
  await expect(cards.nth(4)).toHaveAttribute('href', '/today');
  for (const card of await cards.all()) await expect(card).toHaveAttribute('title', /\S/);
  // A live line on the cards that have one (the MOCK sample has notices waiting and a full log).
  await expect(cards.nth(0).locator('[data-part="start-count"]')).toContainText(/notices? waiting/);
  await expect(cards.nth(2).locator('[data-part="start-count"]')).toContainText(/waiting/);
  await expect(cards.nth(3).locator('[data-part="start-count"]')).toContainText(/lines? in the log/);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'start-here');
  await cards.nth(2).click();
  await expect(page).toHaveURL(/\/approvals$/);
});
