// F-1: click a notice row and read a panel built only from that row (What, then Why when the row gives a reason,
// then Next step). With the row closed the panel is not there. No model host is called. The server route and the missing
// notice are proved in notice.test.ts, where the same builder is compared with the route's answer.
import { expect, findings, open, row, test, total } from './kit.ts';

const MODEL_HOST = /bedrock|openai\.com|anthropic\.com|generativelanguage|cohere\.ai|mistral\.ai/i;

test('Notice: a row explains itself from its own fields, and no model host is called', async ({ page }) => {
  const hosts: string[] = [];
  page.on('request', (request) => {
    if (MODEL_HOST.test(request.url())) hosts.push(request.url());
  });

  await open(page, '/notice');
  await expect(total(page)).toHaveText(/\d+ notices/);
  await expect(row(page, 0)).toContainText('advisory-sample.csv');
  await expect(page.locator('[data-part="explain"]')).toHaveCount(0);

  await row(page, 0).getByRole('button').click();
  const panel = page.locator('[data-part="explain"]');
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('advisory-sample.csv');
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('Fixes found');
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('openssl');
  // This notice has a critical fix and a server that a person checks: the Why part says both, from the row's fields.
  const why = panel.locator('[data-part="explain-why"]');
  await expect(why).toContainText('CVE-2023-38545 is rated critical. A critical fix needs two approvals.');
  await expect(why).toContainText('A person checks: lab-db-1: kernel.');
  await expect(panel.locator('[data-part="explain-next-step"]')).toContainText(
    'a critical fix then needs a second manager',
  );
  await page.keyboard.press('Escape');

  // A notice with nothing to fix gives no reason and nothing invented: only what it is, and "No action is needed."
  await row(page, 1).getByRole('button').click();
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('alas-curl-notice.csv');
  await expect(panel.locator('[data-part="explain-why"]')).toHaveCount(0);
  await expect(panel).not.toContainText('two approvals');
  await expect(panel.locator('[data-part="explain-next-step"]')).toContainText('No action is needed.');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  expect(hosts).toEqual([]);
});
