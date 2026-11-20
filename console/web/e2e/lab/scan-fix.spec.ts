// Goal C, milestone 4 (#444): a real fix closes one scanner finding, driven with no hands on the lab console (lab/scan-fix.sh starts it).
// The answer of the `scan-oss` command (every finding that has a fix and is HIGH or CRITICAL) is dropped alone on the Notice page, recorded,
// the group of ONE package is asked for and approved, the real `update-packages` fix runs on the lab servers, and the Audit line names it.
// lab/scan-fix.sh scans again afterwards and diffs the two answers. Runs only from there: DF_E2E_LAB=1, DF_SCANFIX=1, DF_SCANFIX_ANSWER
// (the saved answer), DF_SCANFIX_PKG (the package) and DF_SCANFIX_OUT (the folder for the pictures and picked.txt).
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { approveNewest, auditIds, auditLine, field, LAB, note, readNotice, signedIn } from './kit.ts';

const OUT = process.env.DF_SCANFIX_OUT ?? '';
const ANSWER = process.env.DF_SCANFIX_ANSWER ?? '';
const PKG = process.env.DF_SCANFIX_PKG ?? '';

test.skip(
  !LAB || !process.env.DF_SCANFIX || !OUT || !ANSWER || !PKG,
  'Set DF_E2E_LAB=1, DF_SCANFIX=1, DF_SCANFIX_OUT, DF_SCANFIX_ANSWER and DF_SCANFIX_PKG to run this (lab/scan-fix.sh does).',
);

/** A picture named for what it is: REAL means the lab servers and the lab bridge, never the sample data. */
const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `${OUT}/REAL-${name}.png`, fullPage: true });

test('scan-fix: a real fix closes one finding, and the Audit line names it', async ({ browser }) => {
  test.setTimeout(60 * 60_000);
  const amit = await signedIn(browser, 'Amit');
  const kishore = await signedIn(browser, 'Kishore');
  const known = await auditIds(kishore, /servers? fixed and checked/);

  // The scan answer, alone: it reads as a notice (in LIVE the bridge reads it with the scan reader).
  const drawer = await readNotice(amit, ANSWER);
  await expect(drawer).toContainText('2 servers need a fix');
  await shot(amit, '1-scan-read');

  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(amit, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  const labels = await drawer
    .getByRole('checkbox')
    .evaluateAll((all) => all.map((box) => box.getAttribute('aria-label') ?? ''));
  const label = labels.find((l) => l.startsWith(`${PKG} → `));
  expect(label, `no group "${PKG}" in: ${labels.join(' | ')}`).toBeTruthy();
  // Only that group: every other box is unticked.
  for (const box of await drawer.getByRole('checkbox').all()) await box.uncheck();
  await drawer.getByRole('checkbox', { name: label! }).check();
  await drawer.getByRole('button', { name: /^Ask to fix 1 group/ }).click();
  await expect(note(amit, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await shot(amit, '2-asked-one-group');

  // A different person approves once, as the sample ops person asked.
  await approveNewest(kishore);
  // A critical or known-exploited group would answer "waiting for another manager" here: lab/scan-fix.sh refuses a CRITICAL package first.
  await expect(note(kishore, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await shot(kishore, '3-approved');

  const line = await auditLine(kishore, /servers? fixed and checked/, undefined, known);
  const text = await line.innerText();
  await line.getByRole('button').first().click();
  const proof = kishore.getByRole('dialog');
  await expect(field(proof, 'Proof')).toContainText('servers fixed and checked again.');
  const proofText = await proof.innerText();
  expect(`${text}\n${proofText}`, 'the Audit line or its proof names the package').toContain(PKG);
  await shot(kishore, '4-audit-line-proof');
  writeFileSync(
    `${OUT}/picked.txt`,
    `package: ${PKG}\ngroup: ${label}\naudit line: ${text.replace(/\s+/g, ' ')}\n\nproof:\n${proofText}\n`,
  );
});
