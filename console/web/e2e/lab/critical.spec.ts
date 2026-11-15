// The critical path on real lab servers, on the console (Goal 41, M2 slice 2.3a): the checks of the old page's
// app/e2e/critical.spec.ts. The notice has one item that the notice rates critical (rsync) and one that is on the CISA
// list of flaws that attackers use (the kernel). Ben (ops) asks; Mei, a manager, gives the first approval and nothing
// runs; the same manager is refused the second approval; Dev, a second manager, gives it and the fix runs. Runs only
// from lab/e2e.sh (DF_E2E_LAB=1 and DF_E2E_CRITICAL=1). The bridge still records "TEST approval by agent".
//
// What the console cannot do yet, named here rather than skipped (docs/FUTURE.md rows 45, 50 and 51):
// - The clock of a critical notice: 72 hours for the reply and 7 days for the fix "left", "met" and "Overdue by a day"
//   after the page's clock moves 8 days. The console has no clock, so none of those checks runs here. The proof's own
//   line ("finished … after the notice arrived. The limit is 7 days.") is checked on the Audit line instead.
// - The reply page for the sender of the notice (status Open, its 72-hour clock, "the reply was sent"): row 45.
// - The proof as a PDF (the old "Print or save as PDF"): row 51.
// - Why the fix is critical at the moment it waits for the second manager: the old waiting panel said it there. The
//   console's proof says it after the fix; the waiting row names the request and both people, not the reason.
import { expect, test, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  commandsSent,
  field,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  SHOTS,
  signedIn,
} from './kit.ts';

const file = `${SCENARIOS}/critical-notice.csv`;

test.skip(
  !LAB || !process.env.DF_E2E_CRITICAL,
  'Set DF_E2E_LAB=1 and DF_E2E_CRITICAL=1 to run the critical path against the lab (lab/e2e.sh does).',
);

/** The notice, read again while the scanner is behind (the old page waited and dropped the file again). */
async function readWhenScannerReady(page: Page) {
  for (let i = 0; i < 30; i++) {
    const drawer = await readNotice(page, file);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    if (!(await field(found, 'The scanner').count())) return drawer;
    await page.waitForTimeout(45_000);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

/** The ops person asks for the second approval of the fix that waits: the request Ben asked for, not the newest row. */
async function askForSecondApproval(page: Page): Promise<void> {
  const waiting = page.getByRole('row').filter({ hasText: 'Waits for a second manager' }).first();
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  await waiting.getByRole('checkbox').check();
  await page.locator('[data-action="second"]').click();
  await expect(note(page, 'Asked. A manager who did not approve it first decides')).toBeVisible({
    timeout: 30_000,
  });
}

test('lab: a critical notice. Two approvals by name, the fix, the proof, the audit', async ({ browser }) => {
  test.setTimeout(30 * 60_000);
  // 1. The console is LIVE and a person is signed in: the old page's people list, with the name from the sign-in.
  const ben = await signedIn(browser, 'Ben Tan');
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

  // 2. The notice: both fixes are marked critical, each with its reason, and a critical fix says that it needs two
  //    approvals before a person records or asks for anything. The old page's "2 servers need a fix" is the match's
  //    own count here (the console has no server list).
  const drawer = await readWhenScannerReady(ben);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  await expect(found).toContainText('CVE-2026-70458 is rated critical.');
  await expect(found).toContainText('It needs two approvals.');
  await expect(found).toContainText('CVE-2025-38352 is on the CISA list of flaws that attackers use');
  await ben.screenshot({ path: `${SHOTS}/c-k1-critical-review.png`, fullPage: true });

  // The restart fix is not ticked: the console lists the groups after the notice is recorded, and starts a group that
  // needs a restart unticked. rsync is the only fix asked for, as on the old review card.
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  await expect(drawer.getByRole('checkbox', { name: /^rsync → .*, critical$/ })).toBeChecked();
  await expect(drawer.getByRole('checkbox', { name: /^kernel → / })).not.toBeChecked();
  await expect(drawer.getByRole('button', { name: 'Ask to fix 1 group' })).toBeEnabled();

  // 3. The first approval starts nothing. The fix waits for a manager; the row names the manager who approved first,
  //    and the bridge sent no command.
  const before = await commandsSent(ben);
  await drawer.getByRole('button', { name: 'Ask to fix 1 group' }).click();
  await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await ben.screenshot({ path: `${SHOTS}/c-k1b-asked.png`, fullPage: true });
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'A critical fix: nothing runs until a second manager approves.')).toBeVisible({
    timeout: 60_000,
  });
  const fixRequest = mei.getByRole('row').filter({ hasText: 'Waits for a second manager' }).first();
  await expect(fixRequest).toBeVisible();
  await expect(fixRequest).toContainText('Mei Lin');
  expect(await commandsSent(mei)).toBe(before);
  await mei.screenshot({ path: `${SHOTS}/c-k2-waits-for-manager.png`, fullPage: true });
  // The clock of this notice (72 hours for the reply, 7 days for the fix) has no console home: FUTURE row 50.

  // 4. The second approval cannot come from the first approver, and not from an ops engineer. The old page asked the
  //    bridge with picked names; here the page is the guard: an ops person has no Approve button at all, and the
  //    bridge refuses the manager who gave the first approval, in its own words.
  await ben.goto('/approvals');
  await expect(ben.locator('[data-action="approve"]')).toHaveCount(0);
  await askForSecondApproval(ben);

  await mei.goto('/approvals');
  const secondRequest = mei.locator('[role="row"][data-index="0"]');
  await expect(secondRequest).toContainText('Second approval of a critical fix');
  await secondRequest.getByRole('checkbox').check();
  await mei.locator('[data-action="approve"]').click();
  await expect(
    note(mei, 'The second approval must come from another person than the first approval.'),
  ).toBeVisible({ timeout: 60_000 });
  // The Approvals list asks again every five seconds, so the new state can come a moment after the note.
  await expect(secondRequest).toContainText('Did not start', { timeout: 30_000 });
  // A refused approval decides that request, so the ops person asks again for the second manager.
  await ben.goto('/approvals');
  await askForSecondApproval(ben);

  // 5. The second manager approves. Only now the fix runs, and the page follows it to its end.
  const dev = await signedIn(browser, 'Dev Kumar');
  await approveNewest(dev, 'Second approval of a critical fix');
  await expect(note(dev, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await expect(note(dev, /The fix ran: 2 servers fixed and healthy\./)).toBeVisible({
    timeout: 20 * 60_000,
  });
  expect(await commandsSent(dev)).toBeGreaterThan(before);
  await dev.screenshot({ path: `${SHOTS}/c-k3-fixed.png`, fullPage: true });

  // 6. The proof names both people, and says why the fix was critical.
  const line = await auditLine(dev, /servers? fixed and checked/);
  await expect(line).toContainText('2 of 2 servers fixed and checked');
  await line.getByRole('button').first().click();
  const proof = dev.getByRole('dialog');
  await expect(field(proof, 'First approval')).toContainText('Mei Lin');
  await expect(field(proof, 'Management approval')).toContainText('Dev Kumar');
  await expect(field(proof, 'Critical')).toContainText('rsync: CVE-2026-70458 is rated critical.');
  await expect(field(proof, 'Critical')).toContainText('The limit is 7 days.');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await dev.screenshot({ path: `${SHOTS}/c-k4-proof.png`, fullPage: true });
  // The reply page for the sender (status, its 72-hour clock, "the reply was sent") has no console home: FUTURE row 45.
  // The proof as a PDF (the old savePdf) has no console home either: FUTURE row 51.

  // 7. Audit: every line has a name. The first approval is its own line, and the fix's line names the first approver,
  //    the manager, the doer and the reviewer (the old page's "audit-roles").
  await dev.goto('/audit');
  const first = dev.getByRole('row').filter({ hasText: 'First approval of a critical fix' }).first();
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(first).toContainText('approved-1');
  const fixLine = dev
    .getByRole('row')
    .filter({ hasText: /servers? fixed and checked/ })
    .first();
  await fixLine.getByRole('button').first().click();
  const audit = dev.getByRole('dialog');
  await expect(field(audit, 'Who')).not.toBeEmpty();
  await expect(field(audit, 'First approval')).toContainText('Mei Lin');
  await expect(field(audit, 'Management approval')).toContainText('Dev Kumar');
  await expect(field(audit, 'Done by')).toContainText('AWS Systems Manager');
  await expect(field(audit, 'Checked by')).not.toBeEmpty();
  await dev.screenshot({ path: `${SHOTS}/c-k5-audit.png`, fullPage: true });
  // "📨 Reply sent" is a reply-page line (FUTURE row 45). The overdue clock after 8 days, with the reply clock met, is
  // the clock of this notice (FUTURE row 50), so it is not checked here.
});
