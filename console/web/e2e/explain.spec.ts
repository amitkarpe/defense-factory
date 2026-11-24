// F-1: click a notice row and read a panel built only from that row (What, then Why when the row gives a reason,
// then Next step). With the row closed the panel is not there. No model host is called. There is no route for the
// reading: the builder is in contract/explain.ts and its text is proved in explain.test.ts.
import type { APIRequestContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { as, expect, findings, note, open, row, SERVER, test, total } from './kit.ts';

/** What the console holds that a write would change: the recorded notices, the requests and the Audit lines. */
async function held(
  request: APIRequestContext,
): Promise<{ notices: number; requests: number; audit: number }> {
  const headers = { 'x-df-console': 'page', 'x-df-person': encodeURIComponent('Ben Tan') };
  const total = async (path: string): Promise<number> => {
    const answer = await request.get(`${SERVER}${path}`, { headers });
    expect(answer.status(), path).toBe(200);
    return ((await answer.json()) as { total: number }).total;
  };
  return {
    notices: await total('/v1/notice/samples?limit=1'),
    requests: await total('/v1/operations/requests?limit=1'),
    audit: await total('/v1/audit/entries?limit=1'),
  };
}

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
  // Nobody is picked: the next step says how to ask. What is one line for each fact.
  await expect(panel.locator('[data-part="explain-next-step"]')).toContainText(
    'Pick a person in the header to ask',
  );
  expect(await panel.locator('[data-part="explain-what"] li').count()).toBeGreaterThan(2);
  // Issue #506, item 4: each fact is here once. The numbers are in the What list, and no second list of them follows it.
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('7 servers need a fix');
  // The urgency of each fix stays on the page now that the list of fields is gone (Codex P2 on #508).
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('urgency');
  await expect(page.locator('[data-part="drawer"] dt')).toHaveCount(0);
  // Goal F (#467), M4: in Sample there is no AI reader. The panel says it is not the AI and offers no button to ask it.
  await expect(panel.locator('[data-part="explain-by"]')).toHaveText(
    'Written from this row’s own fields. Not the AI.',
  );
  // The button is on the sample page so a person finds it; pressed, it says honestly that no AI model is connected.
  await page.getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.locator('[data-part="ai-not"]')).toContainText('Not the AI: this is the sample page');
  await expect(page.locator('[data-part="ai-answer"]')).toHaveCount(0);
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

test('Notice: the next step fits the person who reads', async ({ page }) => {
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  await row(page, 0).getByRole('button').click();
  await expect(page.locator('[data-part="explain-next-step"]')).toContainText(
    'Ask to fix. A manager decides in Approvals',
  );
  await expect(page.locator('[data-part="explain-next-step"]')).not.toContainText('Pick a person');
});

test('Notice: "handled before" and the four answers are What, and are in Sample', async ({ page }) => {
  await open(page, '/notice');
  await row(page, 5).getByRole('button').click();
  const panel = page.locator('[data-part="explain"]');
  await expect(panel.locator('[data-part="explain-what"]')).toContainText('handled before on 2026-11-10');
  await expect(panel.locator('[data-part="explain-why"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await row(page, 6).getByRole('button').click();
  await expect(panel.locator('[data-part="explain-what"]')).toContainText(
    'The four answers: fix 0, hosted 0, not ours 1',
  );
});

test('Notice: the result of "Read a notice" has the same reading: a pasted text says to drop it again, a notice as text says it was not read and nothing is decided yet', async ({
  page,
}) => {
  await open(page, '/notice');
  await as(page, 'Ben Tan'); // the next step reads "Ask to fix" for a person who can ask; with nobody picked it says to pick one
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(found.locator('[data-part="explain-what"]')).toContainText('Fixes found');
  await expect(found.locator('[data-part="explain-next-step"]')).toContainText('Ask to fix');
  // A text has no rows: it says so, and does not say "A person reads the rows".
  await drawer.getByLabel('The notice').fill('Please patch curl on every server.');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(found.locator('[data-part="explain-next-step"]')).toContainText(
    'Drop it again as CSV, Excel or JSON',
  );
  await expect(found).not.toContainText('A person reads the rows');

  // Issue #506, item 1: a product's notice that arrived as text. "Drop it again as CSV" is no next step for the vendor's
  // own words, so the reading says what it is (not read here, nothing decided, the lab's reader or a person) and says it once.
  await drawer
    .getByLabel('Or choose a file (CSV, JSON or text), or several files (Excel too)')
    .setInputFiles({
      name: 'hosted-product-notice.txt',
      mimeType: 'text/plain',
      buffer: readFileSync('../../lab/scenarios/hosted-product-notice.txt'),
    });
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const text = found.locator('[data-part="explain"]');
  await expect(text.locator('[data-part="explain-what"]')).toContainText('hosted-product-notice.txt');
  await expect(text.locator('[data-part="explain-next-step"]')).toContainText(
    'This notice was not read here: it came as text, and Sample reads tables only. Nothing is decided yet.',
  );
  await expect(text).not.toContainText('Nothing to fix here');
  await expect(text).not.toContainText('Drop it again as CSV');
  // The reader's own limit is the file's sentence, not a reason: the Why part does not repeat it.
  await expect(text.locator('[data-part="explain-why"]')).toHaveCount(0);
  await expect(text).not.toContainText('is read in the lab only');
});

test('Notice: ?open= opens that notice, and a name that is no notice says so', async ({ page }) => {
  await open(page, '/notice?open=advisory-sample.csv');
  await expect(page.locator('[data-part="explain-what"]')).toContainText('advisory-sample.csv');
  await page.keyboard.press('Escape');
  await open(page, '/notice?open=not-a-notice.csv');
  await expect(page.locator('[data-part="open-missing"]')).toContainText('not-a-notice.csv');
  await expect(page.locator('[data-part="explain"]')).toHaveCount(0);
});

// Goal B2 (#468). Safety rule it guards: the AI path writes nothing. The page says what a fix would run (the fixed
// command names and the server count, from the row and a fixed table: no instance id, no account), and that the
// reading wrote nothing. The step proves it is true: the Audit list has the same revision before and after the read.
test('Notice: "Read a notice" says what a fix would run and that nothing has been written, and the log is as it was', async ({
  page,
  request,
}) => {
  await open(page, '/notice');
  await as(page, 'Ben Tan');
  const before = await held(request);
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const plan = found.locator('[data-part="explain-plan"]');
  // Meaning, not wording: the plan names both fixed commands and says how many servers.
  await expect(plan).toContainText('update-packages');
  await expect(plan).toContainText('check-packages');
  await expect(plan).toContainText(/\d+ servers?/);
  await expect(plan).not.toContainText(/\bi-[0-9a-f]{8}|\d{12}/); // no instance id and no account number
  // contract: these exact words are the promise of Goal B2 (#468), so the words are checked on purpose.
  await expect(found.locator('[data-part="explain-nothing-written"]')).toHaveText(
    'Nothing has been written.',
  );
  expect(await held(request)).toEqual(before);

  // A text with no rows gives no plan, and still says that nothing was written.
  await drawer.getByLabel('The notice').fill('Please patch curl on every server.');
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(found.locator('[data-part="explain-plan"]')).toHaveCount(0);
  // contract: the same promise, with the same exact words.
  await expect(found.locator('[data-part="explain-nothing-written"]')).toHaveText(
    'Nothing has been written.',
  );
  expect(await held(request)).toEqual(before);

  // The check can fail: asking for a fix is a write, and the same counts then move (one more request).
  await drawer.getByLabel('The notice').fill('');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  await drawer.getByRole('button', { name: /^Ask to fix \d+ groups?$/ }).click();
  await expect(note(page, 'a critical fix then needs a second manager')).toBeVisible();
  expect((await held(request)).requests).toBe(before.requests + 1);
});
