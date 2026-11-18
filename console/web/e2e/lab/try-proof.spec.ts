// The hand trial of Goal B, driven with no hands (docs/foundation/B-try.md, lab/try-proof.sh): the clicks of its two parts, with a
// full-page picture after each step. lab/try-proof.sh starts the lab console (lab/hand-trial.sh), plants the fault, runs Part 1,
// clears the fault, runs Part 2. Runs only from there: DF_E2E_LAB=1, DF_TRY_PROOF=1, DF_TRY_PART=1|2 and DF_TRY_OUT (the folder
// of the pictures). Amit asks; Kishore, a different manager, approves (lab/tools/test-people.ts --trial). The picture names and
// their guide steps are in lab/try-steps.tsv, the same table the script writes STEPS.txt from. The checks are the ones of
// failure.spec.ts and fix.spec.ts; the button names are the guide's.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { STOPPED_FIX, stoppedFixGaps } from '../acceptance.ts';
import {
  approveNewest,
  askToFix,
  auditIds,
  auditLine,
  field,
  fromLab,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  server,
  signedIn,
} from './kit.ts';

const OUT = process.env.DF_TRY_OUT ?? '';
const PART = process.env.DF_TRY_PART ?? '';
const file = fromLab(process.env.DF_E2E_FILE ?? '') || `${SCENARIOS}/lab-advisory.csv`;
const ASKER = 'Amit';
const MANAGER = 'Kishore';
const ok = 'curl-minimal';
const fail = 'sudo';
const A = server('a');
const B = server('b');

test.skip(
  !LAB || !process.env.DF_TRY_PROOF || !OUT,
  'Set DF_E2E_LAB=1, DF_TRY_PROOF=1 and DF_TRY_OUT to run the hand trial (lab/try-proof.sh does).',
);

/** The names of the pictures, from the one table the script also reads (lab/try-steps.tsv). */
const PICTURES = readFileSync(new URL('../../../../lab/try-steps.tsv', import.meta.url), 'utf8')
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => line.split('\t')[0]);

/** A full-page picture, named by the table: a name that is not in it is a mistake of this spec. */
async function shot(page: Page, name: string): Promise<void> {
  if (!PICTURES.includes(name)) throw new Error(`${name} is not in lab/try-steps.tsv.`);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

/** The notice, read again while the scanner is behind (the same as failure.spec.ts): up to 30 reads, 45 s apart. */
async function readWhenScannerReady(page: Page) {
  for (let i = 0; i < 30; i++) {
    const drawer = await readNotice(page, file);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    if (!(await field(found, 'The scanner').count())) return drawer;
    await page.waitForTimeout(45_000);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

test('try, Part 1: a fix stops on the planted fault, and its roll-back', async ({ browser }) => {
  test.skip(PART !== '1', 'DF_TRY_PART=1 runs Part 1.');
  test.setTimeout(60 * 60_000);
  const amit = await signedIn(browser, ASKER);

  // Setup: the LIVE console, signed in (the servers and the scanner were checked by hand-trial.sh before this).
  await amit.goto('/');
  await expect(amit.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await shot(amit, '01-setup-ready');

  // 1. Read a notice.
  const drawer = await readWhenScannerReady(amit);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  await expect(drawer).toContainText('Nothing has been written.');
  await shot(amit, '02-notice-read');

  // 2. Record it to fix it; untick every group, tick curl-minimal and sudo (curl-minimal must be listed first); ask.
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(amit, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  const labels = await drawer
    .getByRole('checkbox')
    .evaluateAll((all) => all.map((box) => box.getAttribute('aria-label') ?? ''));
  const at = (name: string): number => labels.findIndex((label) => label.startsWith(`${name} → `));
  expect(at(ok), `"${ok}" must be listed before "${fail}": ${labels.join(' | ')}`).toBeGreaterThanOrEqual(0);
  expect(at(fail)).toBeGreaterThan(at(ok));
  for (const box of await drawer.getByRole('checkbox').all()) await box.uncheck();
  for (const name of [ok, fail])
    await drawer.getByRole('checkbox', { name: new RegExp(`^${name} → `) }).check();
  await drawer.getByRole('button', { name: 'Ask to fix 2 groups' }).click();
  await expect(note(amit, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await shot(amit, '03-asked-2-groups');

  // A different manager approves once: the run stops.
  const kishore = await signedIn(browser, MANAGER);
  await approveNewest(kishore, 'Fix a notice');
  await expect(note(kishore, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const stoppedNote = note(kishore, /stopped/i);
  await expect(stoppedNote.first()).toBeVisible({ timeout: 10 * 60_000 });
  const noteText = await stoppedNote.first().innerText();
  await shot(kishore, '04-approved-stopped');

  // The proof on the Stopped Audit line.
  const line = await auditLine(kishore, /Stopped\. 0 of 2 servers fixed/);
  const entryId = await line.getAttribute('data-row');
  expect(entryId, 'the fix line has its log id').toBeTruthy();
  await line.getByRole('button').first().click();
  const proof = kishore.getByRole('dialog');
  await expect(field(proof, 'Proof')).toHaveText('0 of 2 servers fixed and checked again.');
  await expect(field(proof, `What changed on ${A}`)).toContainText('Changed and checked');
  await expect(field(proof, `What changed on ${A}`)).toContainText('Did not complete');
  await expect(field(proof, `What changed on ${B}`)).toHaveText('Not touched');
  await expect(proof).toContainText(/-a: sudo\./);
  await expect(proof).toContainText(/Not touched, because the fix did not complete on \S+-a\./);
  const seen = [noteText, await line.innerText(), await proof.innerText()].join('\n');
  expect(stoppedFixGaps(seen, A, B), STOPPED_FIX).toEqual([]);
  await shot(kishore, '05-audit-stopped-proof');

  // 3. Roll back: Amit ticks the Stopped line and presses "Roll back"; Kishore approves it in Approvals.
  await kishore.keyboard.press('Escape');
  await expect(kishore.getByRole('dialog')).toBeHidden();
  await amit.goto('/audit');
  const amitLine = amit.locator(`[role="row"][data-row="${entryId}"]`);
  await expect(amitLine).toBeVisible({ timeout: 30_000 });
  await amitLine.getByRole('checkbox').check();
  await amit.locator('[data-action="rollback"]').click();
  await expect(note(amit, 'Asked. A manager who did not ask decides, in Approvals.')).toBeVisible();
  await shot(amit, '06-rollback-asked');

  await approveNewest(kishore, 'Roll back a fix');
  await expect(
    note(kishore, 'Approved. The roll-back started on the bridge; Audit shows when it ends.'),
  ).toBeVisible({ timeout: 60_000 });
  const back = await auditLine(kishore, /Rolled back and checked on 1 server/);
  await expect(back).toContainText('rollback');
  await kishore.goto('/audit');
  await kishore
    .getByRole('row')
    .filter({ hasText: /Stopped\. 0 of 2 servers fixed/ })
    .first()
    .getByRole('button')
    .first()
    .click();
  const after = kishore.getByRole('dialog');
  await expect(field(after, 'Roll-back 1')).toHaveText(
    new RegExp(`^\\S+: ${ok}\\. Rolled back and checked: ${ok} is .+ again\\.$`),
  );
  await shot(kishore, '07-rolled-back-proof');
});

test('try, Part 2: one clean fix, and its Audit line', async ({ browser }) => {
  test.skip(PART !== '2', 'DF_TRY_PART=2 runs Part 2.');
  test.setTimeout(60 * 60_000);
  const amit = await signedIn(browser, ASKER);
  const kishore = await signedIn(browser, MANAGER);
  // The lines of earlier fixes have the same words: the new line is the one that is not here yet.
  const known = await auditIds(kishore, /servers? fixed and checked/);

  // 4. The same notice again; record it, ask, approve.
  const drawer = await readWhenScannerReady(amit);
  await expect(
    field(drawer.getByRole('region', { name: 'What the reader found' }), 'Servers that need a fix'),
  ).toHaveText('2');
  await shot(amit, '08-clean-read');
  await askToFix(amit);
  await shot(amit, '09-clean-asked');
  await approveNewest(kishore);
  await expect(note(kishore, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await shot(kishore, '10-clean-approved');

  // 5. The newest "servers fixed and checked" line: its proof, and no Roll back.
  const line = await auditLine(kishore, /servers? fixed and checked/, undefined, known);
  await expect(line).toContainText('2 of 2 servers fixed and checked');
  const entryId = await line.getAttribute('data-row');
  await line.getByRole('button').first().click();
  const proof = kishore.getByRole('dialog');
  await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Done by')).toContainText('AWS Systems Manager, fixed command');
  await shot(kishore, '11-audit-clean-proof');
  await kishore.keyboard.press('Escape');
  await expect(kishore.getByRole('dialog')).toBeHidden();
  await kishore.locator(`[role="row"][data-row="${entryId}"]`).getByRole('checkbox').check();
  await expect(kishore.locator('[data-action="rollback"]')).toHaveCount(0);
  await shot(kishore, '12-audit-clean-no-rollback');
});
