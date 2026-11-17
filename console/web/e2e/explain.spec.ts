// F-1: click a notice row and read a panel built only from that row. Sample mode works with the panel
// closed. A missing notice says it is not in the log and invents nothing. No model host is called.
import { expect, findings, open, row, test, total } from './kit.ts';

const MODEL_HOST = /bedrock|openai\.com|anthropic\.com|generativelanguage|cohere\.ai|mistral\.ai/i;

test('Notice: a row explains itself, a missing notice does not, and no model host is called', async ({
  page,
}) => {
  const hosts: string[] = [];
  page.on('request', (request) => {
    if (MODEL_HOST.test(request.url())) hosts.push(request.url());
  });

  // Sample mode, panel closed: the list is there and the reading is not.
  await open(page, '/notice');
  await expect(total(page)).toHaveText(/\d+ notices/);
  await expect(row(page, 0)).toContainText('advisory-sample.csv');
  await expect(page.locator('[data-part="explain"]')).toHaveCount(0);

  // A click shows the reading. The words are the row's own: its file, its state, its fix.
  await row(page, 0).getByRole('button').click();
  const panel = page.locator('[data-part="explain"]');
  await expect(panel).toContainText('advisory-sample.csv');
  await expect(panel).toContainText('Fixes found');
  await expect(panel).toContainText('openssl');
  await expect(panel).not.toContainText('Bedrock');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);

  // A name that is not a row. The page says so, and it does not fill in a sample fix.
  await page.goto('/notice/explain?id=not-a-notice.csv');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The notice is not here');
  await expect(alert).toContainText('This notice is not in the log.');
  await expect(page.locator('[data-part="explain"]')).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('openssl');
  expect(hosts).toEqual([]);
});
