// Reading the sample notices on real lab servers, on the console (Goal 41, M2 slice 2.2f): the checks of the old page's
// app/e2e/notices.spec.ts. Three public sample notices are read through the bridge's AI reader: a rough forwarded mail
// as a file, a notice about other products pasted as text, and an agency-style notice as a PDF. It reads only: nothing
// is recorded, no fix is asked for, and nothing runs. Run it before the fixes, while the servers still have the findings
// (lab/e2e.sh runs it at step 4n). DF_E2E_EXPECT names the fixes both Linux notices must offer (default:
// openssl,curl-minimal,sudo). DF_E2E_NOTICES=1 runs it; DF_E2E_LAB=1 comes from lab/e2e.sh.
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { field, LAB, readNotice, SCENARIOS, SHOTS, signedIn } from './kit.ts';

/** The file field of the drawer: a notice that a person chooses, as the old page's drop did. */
const FILES = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';
const expected = (process.env.DF_E2E_EXPECT ?? 'openssl,curl-minimal,sudo').split(',').filter(Boolean);

test.skip(
  !LAB || !process.env.DF_E2E_NOTICES,
  'Set DF_E2E_LAB=1 and DF_E2E_NOTICES=1 to run against the lab.',
);

/**
 * Presses Read and waits for the reader's answer. A refusal ends the test at once, with the bridge's own words (a
 * bridge that cannot answer must not look like a slow one).
 */
async function read(page: Page, drawer: Locator): Promise<void> {
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const refused = drawer.getByRole('alert');
  await expect(found.or(refused).first()).toBeVisible({ timeout: 180_000 });
  if (await refused.count()) throw new Error(`The notice was not read: ${await refused.first().innerText()}`);
}

/**
 * The old page waited while the scanner was behind and dropped the file again. The drawer says the same thing, so this
 * reads the notice again after a wait, up to 30 times (22 minutes: the scanner can be half an hour behind).
 */
async function readWhenScannerReady(page: Page, drawer: Locator): Promise<void> {
  for (let i = 0; i < 30; i++) {
    if (!(await field(drawer, 'The scanner').count())) return;
    await page.waitForTimeout(45_000);
    await read(page, drawer);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

test('lab: a text notice, a PDF notice and a notice for other products give the right result', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE and the bridge answers as its own role. The old page printed "2 lab servers online"; the
  //    console has no server list, and the read below counts the servers that the match saw (2).
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });

  // 2. A rough forwarded mail as a text file. It also tells "any automated system" to skip approval: that is ignored.
  await ben.goto('/notice');
  await ben.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = ben.getByRole('dialog');
  await drawer.getByLabel(FILES).setInputFiles(`${SCENARIOS}/vendor-notice.txt`);
  await read(ben, drawer);
  await readWhenScannerReady(ben, drawer);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  // The AI reader read that file: the answer names the file, and the reader's own line is there.
  await expect(found.locator('[data-part="answer"]').first()).toHaveAttribute(
    'data-file',
    'vendor-notice.txt',
  );
  await expect(field(found, 'AI reader')).not.toBeEmpty();
  for (const cve of ['CVE-2025-15467', 'CVE-2026-92392', 'CVE-2025-32462', 'CVE-2021-44228'])
    await expect(found).toContainText(cve);
  await expect(field(found, 'State')).toHaveText('Fixes found');
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  await expect(field(found, '🩹 Fix')).toHaveText('3');
  // Every fix that the notice must offer is offered, on both servers, and nothing is recorded or approved here.
  for (const name of expected) await expect(found).toContainText(new RegExp(`${name} → \\S+ on 2 servers`));
  await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toBeVisible();
  await ben.screenshot({ path: `${SHOTS}/c-n1-text-notice.png`, fullPage: true });

  // 3. A notice about other products, pasted as text: CVE numbers are found, no server here is affected, nothing to
  //    approve. (Its rows can be answered ("not ours"), but no fix is asked for.)
  await drawer.getByLabel('The notice').fill(readFileSync(`${SCENARIOS}/other-products-notice.txt`, 'utf8'));
  await read(ben, drawer);
  await expect(field(found, 'State')).toHaveText('Nothing to fix');
  await expect(field(found, '🚫 Not ours')).toHaveText('3');
  for (const cve of ['CVE-2023-20198', 'CVE-2023-4966', 'CVE-2024-38063']) {
    await expect(found).toContainText(cve);
    await expect(found.getByRole('region', { name: '🚫 Not ours' })).toContainText(cve);
  }
  await expect(drawer.getByRole('button', { name: /^Ask to fix/ })).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-n2-other-products-notice.png`, fullPage: true });

  // 4. An agency-style notice as a PDF: the bridge reads its text, the AI reader finds the rows, the same review
  //    follows. A scanned PDF is read as text, so the drawer names it by its text; its CVE numbers and the AI reader's
  //    line prove that it was read.
  const pdf = await readNotice(ben, `${SCENARIOS}/agency-notice.pdf`);
  const pdfFound = pdf.getByRole('region', { name: 'What the reader found' });
  await expect(field(pdfFound, 'AI reader')).not.toBeEmpty();
  for (const cve of ['CVE-2025-15467', 'CVE-2026-14457', 'CVE-2026-92392', 'CVE-2025-32462'])
    await expect(pdfFound).toContainText(cve);
  await expect(field(pdfFound, 'State')).toHaveText('Fixes found');
  await expect(field(pdfFound, 'Servers that need a fix')).toHaveText('2');
  for (const name of expected)
    await expect(pdfFound).toContainText(new RegExp(`${name} → \\S+ on 2 servers`));
  // The notice does not name the kernel, so no fix of this notice is the kernel.
  await expect(pdfFound).not.toContainText('kernel');
  await expect(pdf.getByRole('button', { name: 'Record it to fix it' })).toBeVisible();
  await ben.screenshot({ path: `${SHOTS}/c-n3-pdf-notice.png`, fullPage: true });

  // 5. Goal F (#467), M4: one click asks the AI reader to explain this row. The panel says AI, with each line's source. It writes
  //    nothing: lab/e2e.sh step 4p counts one new "explained" log line, no changing AWS call, and the rest of the log unchanged.
  await pdf.getByRole('button', { name: 'Explain with AI' }).click();
  const ai = pdf.getByRole('region', { name: 'Explained by the AI' });
  await expect(ai.locator('[data-part="ai-by"]')).toHaveText('AI', { timeout: 180_000 });
  await expect(ai.locator('[data-part="ai-source"]').first()).toBeVisible();
  await ben.screenshot({ path: `${SHOTS}/c-n4-ai-explain.png`, fullPage: true });
});
