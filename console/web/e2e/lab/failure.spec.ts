// The failure path on real lab servers, on the console (Goal 41, M2 slice 2.3a): the checks of the old page's
// app/e2e/failure.spec.ts. One fix fails on purpose on the first server (lab/lab.sh fault a '<DF_E2E_FAIL>'): the run
// stops, the second server is not touched, and the change that was confirmed is taken back and checked. Runs only from
// lab/e2e.sh (DF_E2E_LAB=1 and DF_E2E_FAILURE=1, with no DF_E2E_FILE). The working fix must come before the broken one,
// or nothing would change before the failure.
//
// The proof lists what changed on each server (Goal 42, M2 slice 2.1: "Changed and checked", "Did not complete" and
// "Not touched"), and the fix's own Audit line offers its roll-back (Goal 42, M2 slice 2.2: the "Roll back" action, in
// the old page's words). Ben ticks the line and presses "Roll back"; Mei, who did not ask, approves it in Approvals,
// so the roll-back runs, is checked, and the lab is left as it was (lab/e2e.sh reads the versions back after this step).
import { expect, test, type Page } from '@playwright/test';
import { STOPPED_FIX, stoppedFixGaps } from '../acceptance.ts';
import {
  approveNewest,
  auditLine,
  field,
  fromLab,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  server,
  SHOTS,
  signedIn,
} from './kit.ts';

const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : `${SCENARIOS}/lab-advisory.csv`;
const ok = process.env.DF_E2E_OK ?? 'curl-minimal';
const fail = process.env.DF_E2E_FAIL ?? 'sudo';
const A = server('a');
const B = server('b');

test.skip(
  !LAB || !process.env.DF_E2E_FAILURE,
  'Set DF_E2E_LAB=1 and DF_E2E_FAILURE=1 to run the failure path against the lab (lab/e2e.sh does).',
);

/**
 * The notice, read again while the scanner is behind (the old page waited and dropped the file again). The drawer says
 * the same thing, so this reads it up to 30 times (22 minutes: the scanner can be half an hour behind).
 */
async function readWhenScannerReady(page: Page, notice: string) {
  for (let i = 0; i < 30; i++) {
    const drawer = await readNotice(page, notice);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    if (!(await field(found, 'The scanner').count())) return drawer;
    await page.waitForTimeout(45_000);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

test('lab: a fix fails half-way; the run stops, the second server is not touched, the roll-back is checked', async ({
  browser,
}) => {
  test.setTimeout(45 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. Real servers, and every approval in this run is a test approval. The old page printed "2 lab servers online";
  //    the console has no server list, and the match's own count (2) is the same fact.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

  const drawer = await readWhenScannerReady(ben, file);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  await ben.screenshot({ path: `${SHOTS}/c-f1-review.png`, fullPage: true });

  // 2. Record it, then choose the two fixes: the one that works must run before the one that was broken, or nothing
  //    would change before the failure. The old page's "None" then two ticks starts every group unticked here.
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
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
  await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await ben.screenshot({ path: `${SHOTS}/c-f1b-asked.png`, fullPage: true });

  // 3. Mei approves once. The broken fix stops the run. The page has to show the stop, both servers, and that nothing
  //    was fixed. It does not have to name the servers in one order, or repeat an old sentence.
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const stoppedNote = note(mei, /stopped/i);
  await expect(stoppedNote.first()).toBeVisible({ timeout: 10 * 60_000 });
  const noteText = await stoppedNote.first().innerText();
  await mei.screenshot({ path: `${SHOTS}/c-f2-stopped.png`, fullPage: true });

  // 4. The proof on the fix's Audit line: no server is fixed, and every open fix is listed with its server. The proof
  //    also says what changed on each server (FUTURE row 49): the confirmed change on the first server, the fix that
  //    did not complete, and "Not touched" for the server never sent a fix. The second server's two fixes say "Not
  //    touched, because the fix did not complete on …-a": the old "server b: not touched".
  const line = await auditLine(mei, /Stopped\. 0 of 2 servers fixed/);
  const entryId = await line.getAttribute('data-row');
  expect(entryId, 'the fix line has its log id').toBeTruthy();
  await line.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(field(proof, 'Proof')).toHaveText('0 of 2 servers fixed and checked again.');
  await expect(field(proof, `What changed on ${A}`)).toContainText('Changed and checked');
  await expect(field(proof, `What changed on ${A}`)).toContainText('Did not complete');
  await expect(field(proof, `What changed on ${B}`)).toHaveText('Not touched');
  await expect(proof.locator('dt', { hasText: /^Not fixed \d+$/ })).toHaveCount(3);
  await expect(proof).toContainText(/-a: sudo\./);
  await expect(proof).toContainText(/Not touched, because the fix did not complete on \S+-a\./);
  await expect(proof).toContainText(/-b: /);
  const seen = [noteText, await line.innerText(), await proof.innerText()].join('\n');
  expect(stoppedFixGaps(seen, A, B), STOPPED_FIX).toEqual([]);
  await mei.screenshot({ path: `${SHOTS}/c-f2b-proof.png`, fullPage: true });

  // 5. The roll-back is asked from the fix's own Audit line (FUTURE row 49): Ben ticks it and presses "Roll back".
  //    Nothing runs; Mei, who did not ask, decides it in Approvals.
  await mei.keyboard.press('Escape');
  await expect(mei.getByRole('dialog')).toBeHidden();
  await ben.goto('/audit');
  const benLine = ben.locator(`[role="row"][data-row="${entryId}"]`);
  await expect(benLine).toBeVisible({ timeout: 30_000 });
  await benLine.getByRole('checkbox').check();
  await ben.locator('[data-action="rollback"]').click();
  await expect(note(ben, 'Asked. A manager who did not ask decides, in Approvals.')).toBeVisible();

  await approveNewest(mei, 'Roll back a fix');
  await expect(
    note(mei, 'Approved. The roll-back started on the bridge; Audit shows when it ends.'),
  ).toBeVisible({ timeout: 60_000 });

  // 6. The roll-back is done and checked: the old "Rolled back and checked on 1 server", the line in the log, and the
  //    fix's proof naming the package that went back (the old "↩️ curl-minimal: rolled back to").
  const back = await auditLine(mei, /Rolled back and checked on 1 server/);
  await expect(back).toContainText('rollback');
  await mei.goto('/audit');
  const fixLine = mei
    .getByRole('row')
    .filter({ hasText: /Stopped\. 0 of 2 servers fixed/ })
    .first();
  await fixLine.getByRole('button').first().click();
  const after = mei.getByRole('dialog');
  await expect(field(after, 'Proof')).toHaveText('0 of 2 servers fixed and checked again.');
  await expect(field(after, 'Roll-back 1')).toHaveText(
    new RegExp(`^\\S+: ${ok}\\. Rolled back and checked: ${ok} is .+ again\\.$`),
  );
  await mei.screenshot({ path: `${SHOTS}/c-f3-rolled-back.png`, fullPage: true });

  // 7. It is not offered again: a roll-back that was asked and done leaves no offer, so the fix's line has no Roll
  //    back action (the bridge refuses a second one with 409).
  await mei.keyboard.press('Escape');
  await expect(mei.getByRole('dialog')).toBeHidden();
  await mei.goto('/audit');
  const doneLine = mei.locator(`[role="row"][data-row="${entryId}"]`);
  await expect(doneLine).toBeVisible({ timeout: 30_000 });
  await doneLine.getByRole('checkbox').check();
  await expect(mei.locator('[data-action="rollback"]')).toHaveCount(0);
  await mei.screenshot({ path: `${SHOTS}/c-f4-audit.png`, fullPage: true });
});
