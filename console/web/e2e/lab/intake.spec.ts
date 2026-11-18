// An Excel sheet and several notices at once, on the console (Goal 41, M2 slice 2.2g): the checks of the old page's
// app/e2e/intake.spec.ts. An Excel sheet reads like a CSV, and three files at once give one list: the same CVE number in
// two files is one row, shown once. It reads only: nothing is recorded, no fix is asked for, and nothing runs. It runs
// before the fixes, while the servers still have the findings (lab/e2e.sh runs it at step 4x). DF_E2E_EXPECT names the
// fixes the sheet must offer, ticked on the old page (default: curl-minimal,openssl,sudo). DF_E2E_INTAKE=1 runs it;
// DF_E2E_LAB=1 comes from lab/e2e.sh.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { field, LAB, linesOf, SCENARIOS, SHOTS, signedIn } from './kit.ts';

/** The file field of the drawer: one file, or several at once, as the old page's drop did. */
const FILES = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';
const expected = (process.env.DF_E2E_EXPECT ?? 'curl-minimal,openssl,sudo').split(',').filter(Boolean);

test.skip(!LAB || !process.env.DF_E2E_INTAKE, 'Set DF_E2E_LAB=1 and DF_E2E_INTAKE=1 to run against the lab.');

/**
 * Presses Read and waits for the answer of that read (the drawer drops the answer of the read before it, so the wait is
 * on the call, not on the region). A refusal ends the test at once, with the bridge's own words.
 */
async function read(page: Page, drawer: Locator): Promise<void> {
  const answered = page.waitForResponse(
    (r) => /\/v1\/notice\/(match|read)$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST',
    { timeout: 180_000 },
  );
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await answered;
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const refused = drawer.getByRole('alert');
  await expect(found.or(refused).first()).toBeVisible({ timeout: 180_000 });
  if (await refused.count()) throw new Error(`The notice was not read: ${await refused.first().innerText()}`);
}

/**
 * The old page waited while the scanner was behind and dropped the file again. The drawer says the same thing, so this
 * reads the chosen files again after a wait, up to 30 times (22 minutes: the scanner can be half an hour behind).
 */
async function readWhenScannerReady(page: Page, drawer: Locator): Promise<void> {
  for (let i = 0; i < 30; i++) {
    if (!(await field(drawer, 'The scanner').count())) return;
    await page.waitForTimeout(45_000);
    await read(page, drawer);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

test('lab: an Excel file gives the right list; three files at once give one list, each CVE once', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE and the bridge answers as its own role. The old page printed "2 lab servers online"; the
  //    console has no server list, and the reads below count the servers that the match saw (2).
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });
  // The log's drop lines before the reads. The old page wrote one for each drop; the console writes one only when a
  // notice is recorded, so a read must add none (the read-only rule, and the gap the PR body names).
  const drops = await linesOf(ben, 'drop');

  await ben.goto('/notice');
  await ben.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = ben.getByRole('dialog');
  const found = drawer.getByRole('region', { name: 'What the reader found' });

  // 2. The Excel sheet alone: three Linux rows, one hosted product, one product we do not use.
  await drawer.getByLabel(FILES).setInputFiles(`${SCENARIOS}/vulnerability-sheet.xlsx`);
  await read(ben, drawer);
  await readWhenScannerReady(ben, drawer);
  await expect(field(found, 'State')).toHaveText('Fixes found');
  // The old page's title "2 servers need a fix", as a count.
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  // Every fix that the sheet must offer is offered, on both servers, and none of them is left out (the old page's
  // ticked box: the console starts every group ticked).
  for (const name of expected) await expect(found).toContainText(new RegExp(`${name} → \\S+ on 2 servers`));
  await expect(field(found, '🩹 Fix')).toHaveText(String(expected.length));
  await expect(field(found, '☁️ Hosted, no action')).toHaveText('1');
  await expect(field(found, '🚫 Not ours')).toHaveText('1');
  await expect(field(found, '🙋 Needs a person')).toHaveText('0');
  await expect(found.getByRole('region', { name: '☁️ Hosted, no action' })).toContainText('Confluence');
  await expect(found.getByRole('region', { name: '🚫 Not ours' })).toContainText('cisco-ios-xe');
  // A table needs no AI reader: the old page showed no agent note, and the drawer has no AI reader line.
  await expect(field(found, 'AI reader')).toHaveCount(0);
  // The console records a notice and then asks (slice 2.2c), so this is the button that the old page's "Approve fix
  // on 2 servers" stands for. This step presses neither.
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toBeVisible();
  await ben.screenshot({ path: `${SHOTS}/c-x1-excel.png`, fullPage: true });

  // 3. Three files at once: the table (CSV), the Excel sheet and a vendor mail. One list. The old page's "Other files"
  //    is the drawer's Remove: the chosen files are replaced, never added to the ones read before.
  await drawer.getByRole('button', { name: 'Remove vulnerability-sheet.xlsx' }).click();
  await drawer
    .getByLabel(FILES)
    .setInputFiles([
      `${SCENARIOS}/lab-advisory.csv`,
      `${SCENARIOS}/vulnerability-sheet.xlsx`,
      `${SCENARIOS}/self-managed-notice.txt`,
    ]);
  await read(ben, drawer);
  await readWhenScannerReady(ben, drawer);
  // One list, named by the three files that were read (the old page: "From lab-advisory.csv,
  // vulnerability-sheet.xlsx, self-managed-notice.txt.").
  await expect(found.locator('[data-part="answer"]').first()).toHaveAttribute(
    'data-file',
    'lab-advisory.csv, vulnerability-sheet.xlsx, self-managed-notice.txt',
  );
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  // A fix in two files is one row, not two: each CVE number is read once (the old page counted one box per fix).
  // The check is on the Fix field only (its dd lines). The reading in plain words repeats "pkg → version" in its What
  // line, and that is a list item, not a Fix line, so it must not be counted here.
  // contract: the Fix field's dd text starts with "<package> → " (ReadNotice.tsx noticeFields).
  for (const name of expected) {
    await expect(found.locator('dd', { hasText: new RegExp(`^${name} → `) })).toHaveCount(1);
  }
  // Only the CSV names the kernel, so it joins the list: one fix more than the sheet alone offered.
  await expect(found).toContainText(/kernel → /);
  await expect(field(found, '🩹 Fix')).toHaveText(String(expected.length + 1));
  await expect(field(found, '☁️ Hosted, no action')).toHaveText('1');
  await expect(field(found, '🚫 Not ours')).toHaveText('2'); // cisco-ios-xe and log4j-core
  await expect(field(found, '🙋 Needs a person')).toHaveText('1');
  await expect(found.getByRole('region', { name: '🚫 Not ours' })).toContainText('log4j-core');
  // The one row that needs a person is GitLab (the old page's needs-person box).
  const person = found
    .locator('dt', { hasText: /^A person checks \d+$/ })
    .locator('xpath=following-sibling::dd[1]');
  await expect(person.filter({ hasText: 'GitLab' }).first()).toBeVisible();
  // One read of several files is one record (Goal 42, slice 1.2). The record button is there. Nothing is asked or
  // confirmed yet, and this step presses neither. The old page offered "Approve fix on 2 servers" here.
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toHaveCount(1);
  await expect(drawer.getByRole('button', { name: /^Ask to fix|^Confirm:/ })).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-x2-three-files.png`, fullPage: true });

  // 4. The reply page for the sender of each notice (open, one line per fix "Waiting for approval", the Excel sheet's
  //    own rows only) has no console home yet: a gap in docs/FUTURE.md. What the old page's Audit tab counted for this
  //    drop is kept above, as the drawer's answers; the reads added no line of the log.
  expect(await linesOf(ben, 'drop')).toBe(drops);
  await ben.goto('/audit');
  await ben.screenshot({ path: `${SHOTS}/c-x3-audit.png`, fullPage: true });
});
