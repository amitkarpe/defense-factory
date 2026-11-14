// The memory's tools on the console (Goal 41, M2 slice 2.4b): the checks of the old page's
// app/e2e/memory-tools.spec.ts. Ask the memory with a question, a CVE number and a fixed package; the memory as one
// file; and a file that is not a memory file is refused. It reads the log and adds nothing new to it. It runs after
// e2e/outcomes.spec.ts (the log then has the hosted confirm) and after the main fix, at lab/e2e.sh's step 5s; the file
// it exports is the one that step 5m imports into a second bridge. DF_E2E_FIXED names a package that was fixed in this
// log (for example openssl): the search must find its line and open its proof. DF_E2E_TOOLS=1 runs it; DF_E2E_LAB=1
// comes from lab/e2e.sh.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LAB, linesOf, note, SERVER, SHOTS, signedIn } from './kit.ts';

const fixed = process.env.DF_E2E_FIXED ?? '';

test.skip(!LAB || !process.env.DF_E2E_TOOLS, 'Set DF_E2E_LAB=1 and DF_E2E_TOOLS=1 to run against the lab.');

/** The list's own count, as the console writes it ("4,812 lines"). */
const total = (page: Page) => page.locator('[data-part="total"]');
const rows = (page: Page) => page.locator('[role="row"]');
const count = (n: number): string => `${n.toLocaleString('en-SG')} ${n === 1 ? 'line' : 'lines'}`;

/** What the server answers for one question: the console's list is the server's own list. */
async function asked(page: Page, query: string): Promise<number> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?${query}&limit=1`);
  if (answer.status() !== 200) throw new Error(`The log's answer for ${query}: ${answer.status()}.`);
  return ((await answer.json()) as { total: number }).total;
}

/** Types a question in the Audit page's search, and waits for the list that the server gives for it. */
async function search(page: Page, question: string): Promise<void> {
  await page.goto('/audit');
  await page.getByRole('searchbox', { name: 'Search the log' }).fill(question);
  // The address holds the question, so a reload gives the same list.
  await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(question).replace(/%20/g, '\\+')}`));
  const n = await asked(page, `q=${encodeURIComponent(question)}`);
  await expect(total(page)).toHaveText(count(n));
}

test('lab: a question finds what was done; the memory exports to one file; a file that is not one is refused', async ({
  browser,
}) => {
  test.setTimeout(5 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE. (The old page's mode line said "Lab"; the console's header says LIVE.)
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  const before = { approved: await linesOf(ben, 'approved'), drop: await linesOf(ben, 'drop') };

  // 2. A question in plain words. The filler words are dropped; the product name is searched, and the confirmed
  //    hosted line is found, with the words that say nothing was sent to a server. (The old page also printed
  //    "for confluence" and a "Needs a person: 1" count card: the console's list has neither, FUTURE row 53.)
  await search(ben, 'What did we do about Confluence?');
  await expect(
    ben.getByText('Confirmed: hosted, no action. Nothing was sent to any server.').first(),
  ).toBeVisible();
  // The GitLab notice is not about Confluence. (A console read writes no line, so its file name is not in the log:
  // FUTURE row 48. The check stays, as the old spec had it.)
  await expect(rows(ben).filter({ hasText: 'self-managed-notice.txt' })).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-t1-search-confluence.png`, fullPage: true });

  // 3. A CVE number: it finds the line that names it. (The old spec asked for the GitLab notice's CVE-2023-7028 and
  //    expected "Needs a person: 1"; a console read writes no line, so that notice has none: FUTURE row 48.)
  await search(ben, 'CVE-2023-22515');
  await expect(ben.locator('[role="row"]', { hasText: 'Confluence' }).first()).toBeVisible();

  // 4. A fixed package: its approved line and its proof, one click away. (The old page had a "✅ Approved" label and
  //    an "Open proof" button; on the console the line's kind is "approved" and the line opens its proof.)
  if (fixed) {
    const mine = await asked(ben, `kind=approved&q=${encodeURIComponent(fixed)}`);
    expect(mine, `an approved line names ${fixed}`).toBeGreaterThan(0);
    await ben.goto(`/audit?kind=approved&q=${encodeURIComponent(`what did we do about ${fixed}?`)}`);
    await expect(total(ben)).toHaveText(count(mine));
    const line = ben.locator('[role="row"][data-index="0"]');
    await expect(line).toContainText('approved');
    await expect(line).toContainText(fixed);
    await line.getByRole('button').first().click();
    const proof = ben.getByRole('dialog');
    await expect(proof).toContainText('Proof');
    await expect(proof).toContainText('fixed and checked again');
    await ben.screenshot({ path: `${SHOTS}/c-t2-search-fixed.png`, fullPage: true });
    await ben.keyboard.press('Escape');
    await expect(proof).toBeHidden();
  }

  // 5. Something that never came: the list is empty, and says so. (The old words were "Nothing in the log for
  //    weblogic.": FUTURE row 53.)
  await search(ben, 'weblogic');
  await expect(rows(ben)).toHaveCount(0);
  await expect(ben.getByText('Nothing matches this search and these filters.')).toBeVisible();

  // 6. The memory as one file: every line the log holds, in the old export's own format.
  await ben.goto('/audit');
  // The list is loaded before anything is selected: a select-all during "Loading" selects nothing.
  await expect(total(ben)).toHaveText(/^[1-9][\d,]* lines?$/);
  await ben.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(ben.locator('[data-part="selection"]')).toContainText('selected');
  const [download] = await Promise.all([
    ben.waitForEvent('download'),
    ben.locator('[data-action="export"]').click(),
  ]);
  const path = `${SHOTS}/memory-export.json`;
  await download.saveAs(path);
  const file = JSON.parse(readFileSync(path, 'utf8')) as {
    format: string;
    version: number;
    entries: { id: string; mode: string }[];
  };
  expect([file.format, file.version]).toEqual(['defense-factory-memory', 1]);
  expect(file.entries.length).toBeGreaterThan(3);
  // Every line of the log, as the old page's export held the whole memory.
  expect(file.entries).toHaveLength(await asked(ben, ''));
  expect(file.entries.every((e) => e.mode === 'LAB')).toBe(true);
  expect(readFileSync(path, 'utf8')).not.toMatch(/\b\d{12}\b|\bi-[0-9a-f]{8,}\b|arn:aws/); // names only: no account number, no resource identifier
  // The same file again adds no line: on the console an import is a command that a manager approves, and its answer
  // names how many lines joined the log. It is not asked here (FUTURE row 53): this step moves the file, it does not
  // change the log.
  expect([await linesOf(ben, 'approved'), await linesOf(ben, 'drop')]).toEqual([
    before.approved,
    before.drop,
  ]);

  // 7. A file that is not a memory file is refused at once, and the log stays as it is.
  await ben.getByRole('button', { name: 'Import memory' }).click();
  const drawer = ben.getByRole('dialog');
  await drawer.getByLabel('Memory file (JSON, from Export)').setInputFiles({
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from('Not a memory file.'),
  });
  await expect(note(ben, 'This is not a Defense Factory memory file.')).toBeVisible({ timeout: 30_000 });
  // The old page also refused a JSON file with the wrong shape before any approval; the console asks a manager, and
  // the bridge refuses when it runs (FUTURE row 53). Nothing is asked here.
  await ben.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  expect([await linesOf(ben, 'approved'), await linesOf(ben, 'drop')]).toEqual([
    before.approved,
    before.drop,
  ]);
  await ben.screenshot({ path: `${SHOTS}/c-t3-export-import.png`, fullPage: true });
});
