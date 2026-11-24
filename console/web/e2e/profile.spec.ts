// The profile (Goal 42, M5 slice 5.1; FUTURE row 65): a person opens it from their name in the header and sees
// their own e-mail, how they signed in and their own actions, and nothing of another person. A signed-out reader
// gets no link and no profile. The LIVE bridge answer was proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import type { APIRequestContext, Page } from '@playwright/test';
import { as, expect, findings, open, SERVER, shot, test } from './kit.ts';

interface Line {
  id: string;
  what: string;
}

/** The Audit lines of one person, as the Audit page's own filter finds them. */
async function lines(request: APIRequestContext, who: string): Promise<Line[]> {
  const answer = await request.get(`${SERVER}/v1/audit/entries?who=${encodeURIComponent(who)}&limit=200`);
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { data: Line[] }).data;
}

/** Opens the profile from the person's name in the header. */
async function profileFromHeader(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('menuitem', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.locator('[data-part="profile-who"]')).toBeVisible();
}

test('Profile: each person sees their own e-mail, method and actions; a reader sees none', async ({
  page,
  request,
}) => {
  // A signed-out reader: no profile link in the header, and the route refuses.
  await open(page, '/audit');
  await expect(page.locator('[data-part="person"]')).toContainText('This Mac');
  await page.locator('[data-part="person"]').click();
  await expect(page.getByRole('menuitem', { name: 'Profile' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect((await request.get(`${SERVER}/v1/profile/me`)).status()).toBe(401);

  // One line of Ben's that is not Mei's, and one of Mei's that is not Ben's.
  const ben = await lines(request, 'Ben Tan');
  const mei = await lines(request, 'Mei Lin');
  const benOnly = ben.slice(0, 5).find((line) => !mei.some((other) => other.what === line.what));
  const meiOnly = mei.slice(0, 5).find((line) => !ben.some((other) => other.what === line.what));
  expect(benOnly, 'Ben has a line of his own').toBeTruthy();
  expect(meiOnly, 'Mei has a line of her own').toBeTruthy();

  // Ben: his name, role, e-mail, how he signed in, and his own actions.
  await as(page, 'Ben Tan');
  await profileFromHeader(page, 'Ben Tan');
  const benWho = page.locator('[data-part="profile-who"]');
  await expect(benWho).toContainText('Ben Tan');
  await expect(benWho).toContainText('Executor (doer)');
  await expect(benWho).toContainText('ben.tan@example.test');
  await expect(benWho).toContainText('an e-mail and a password');
  const benActions = page.locator('[data-part="profile-actions"]');
  await expect(benActions).toContainText(benOnly!.what);
  await expect(benActions).not.toContainText(meiOnly!.what);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'profile-ben');

  // Mei: a person with no e-mail on file, and none of Ben's actions.
  await as(page, 'Mei Lin');
  await expect(page).toHaveURL(/\/profile$/);
  const meiWho = page.locator('[data-part="profile-who"]');
  await expect(meiWho).toContainText('Mei Lin');
  await expect(meiWho).toContainText('Approver (checker)');
  await expect(meiWho).toContainText('No e-mail on file');
  await expect(meiWho).toContainText('an e-mail and a password');
  const meiActions = page.locator('[data-part="profile-actions"]');
  await expect(meiActions).toContainText(meiOnly!.what);
  await expect(meiActions).not.toContainText(benOnly!.what);

  // Dev, the third person: his own e-mail, and none of Ben's actions.
  const dev = await lines(request, 'Dev Kumar');
  const devOnly = dev.slice(0, 5).find((line) => !ben.some((other) => other.what === line.what));
  expect(devOnly, 'Dev has a line of his own').toBeTruthy();
  await as(page, 'Dev Kumar');
  await expect(page).toHaveURL(/\/profile$/);
  const devWho = page.locator('[data-part="profile-who"]');
  await expect(devWho).toContainText('Dev Kumar');
  await expect(devWho).toContainText('dev.kumar@example.test');
  await expect(page.locator('[data-part="profile-actions"]')).toContainText(devOnly!.what);
  await expect(page.locator('[data-part="profile-actions"]')).not.toContainText(benOnly!.what);
});
