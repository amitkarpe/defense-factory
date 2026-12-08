// The critical path on real lab servers, on the console (Goal 41, M2 slice 2.3a): the checks of the old page's
// app/e2e/critical.spec.ts. The notice has one item that the notice rates critical (rsync) and one that is on the CISA
// list of flaws that attackers use (the kernel). Ben (ops) asks; Mei, a manager, gives the first approval and nothing
// runs; the same manager is refused the second approval; Dev, a second manager, gives it and the fix runs. Runs only
// from lab/e2e.sh (DF_E2E_LAB=1 and DF_E2E_CRITICAL=1). The bridge still records "TEST approval by agent".
//
// Goal 42, M1 slice 1.1 restores the reply page and the clock here (docs/FUTURE.md rows 45 and 50): the sender's
// reply is opened from the recorded notice. It shows the status Open, both clocks running ("left"), a person says
// the reply was sent (ops asks, a manager decides), the reply clock is met, and 8 days later the open fix is overdue
// by a day while the reply stays met. What is still not on the console:
// - The card of open critical notices on the old Security page, and why a fix is critical at the moment it waits for
//   the second manager (the old waiting panel said it there). The console's proof says it after the fix; the reply
//   page says it while the notice is open.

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

/** A manager approves the request whose row has these words (the reply that a person said was sent). */
async function approveWords(page: Page, what: string | RegExp): Promise<void> {
  await page.goto('/approvals');
  const row = page.getByRole('row').filter({ hasText: what }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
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

  // 2b. The reply for the sender (Goal 42, M1 slice 1.1): the old reply page, made from the log. The notice is
  //     still open, and both clocks of the critical notice run: 72 hours for the reply and 7 days for the fix.
  const href = await drawer.locator('[data-part="open-reply"]').getAttribute('href');
  if (!href) throw new Error('The recorded notice has no reply link.');
  const reply = await ben.context().newPage();
  await reply.goto(href);
  const box = reply.locator('[data-part="reply"]');
  // The console copies the log every 5 seconds. The page looks again for a few seconds; this check
  // waits a little longer, the same way the later clock check does, so a copy that is a moment behind
  // does not end the run.
  await expect(async () => {
    await reply.reload();
    await expect(box.locator('[data-part="reply-status"]')).toContainText('Open');
  }).toPass({ timeout: 20_000 });
  await expect(box.locator('[data-part="reply-clock"]')).toContainText('CVE-2025-38352 is on the CISA list');
  await expect(box.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'running');
  await expect(box.locator('[data-part="reply-clock-reply"]')).toContainText('left');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'running');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toContainText('left');
  await reply.screenshot({ path: `${SHOTS}/c-k1c-reply.png`, fullPage: true });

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
  // The clock of this notice (72 hours for the reply, 7 days for the fix) is checked on its reply page (2b). The
  // old waiting panel's why is still not on the console; the reply page says it while the notice is open.

  // 4. The second approval cannot come from the first approver, and not from an ops engineer. An ops person has no
  //    Approve button at all. The console refuses the manager who gave the first approval before anything is stored
  //    (#454): the request stays asked, so the second manager can still decide it. The bridge is not asked.
  await ben.goto('/approvals');
  await expect(ben.locator('[data-action="approve"]')).toHaveCount(0);
  await askForSecondApproval(ben);

  await mei.goto('/approvals');
  const secondRequest = mei.locator('[role="row"][data-index="0"]');
  await expect(secondRequest).toContainText('Second approval of a critical fix');
  await secondRequest.getByRole('checkbox').check();
  const sentBeforeRefusal = await commandsSent(mei);
  await mei.locator('[data-action="approve"]').click();
  await expect(note(mei, 'The manager who gave the first approval cannot give the second one.')).toBeVisible({
    timeout: 60_000,
  });
  // The refusal decides nothing: the request still waits, and nothing was sent to a server.
  await expect(secondRequest).toContainText('Waits for a second person');
  expect(await commandsSent(mei)).toBe(sentBeforeRefusal);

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
  await expect(field(proof, 'Call when recorded 1')).toContainText('rsync → ');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await dev.screenshot({ path: `${SHOTS}/c-k4-proof.png`, fullPage: true });
  // The proof as a PDF (Goal 42, M2 slice 2.3: FUTURE row 51): the drawer asks the browser to print once.
  await dev.evaluate(() => {
    const seen = window as Window & { __printed?: number };
    seen.__printed = 0;
    window.print = () => {
      seen.__printed = (seen.__printed ?? 0) + 1;
    };
  });
  await proof.getByRole('button', { name: 'Print or save as PDF' }).click();
  expect(await dev.evaluate(() => (window as Window & { __printed?: number }).__printed)).toBe(1);

  // 7. The reply for the sender: the notice is still open (the kernel fix was not approved), and the fix clock runs
  //    on. A person says that the reply was sent: ops asks, a manager decides. It stops the 72-hour clock; the tool
  //    sends nothing.
  await reply.reload();
  await expect(box.locator('[data-part="reply-status"]')).toContainText('Open');
  await expect(box.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'running');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'running');
  await box.locator('[data-part="reply-sent"]').click();
  await expect(note(reply, 'Asked. A manager decides.')).toBeVisible({ timeout: 30_000 });
  await approveWords(mei, 'The reply was sent');
  await expect(async () => {
    await reply.reload();
    await expect(box.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'met');
  }).toPass({ timeout: 90_000 });
  await expect(box.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'running');
  await reply.screenshot({ path: `${SHOTS}/c-k5-reply-sent.png`, fullPage: true });

  // 8. Audit: every line has a name. The first approval is its own line, and the fix's line names the first approver,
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
  // The reply that a person sent: one line of the log, in the old page's words.
  const sent = await auditLine(dev, /A person sent the reply/);
  await expect(sent).toContainText('A person sent the reply');
  await dev.screenshot({ path: `${SHOTS}/c-k5-audit.png`, fullPage: true });

  // 9. Eight days later (only the reply page's clock is moved): the reply stays met, and the open fix is overdue by
  //    a day, as the old page's clock said.
  await reply.clock.setFixedTime(new Date(Date.now() + 8 * 86400_000));
  await reply.reload();
  await expect(box.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'met');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'overdue');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toContainText('Overdue by 1 day');
  await reply.screenshot({ path: `${SHOTS}/c-k7-overdue.png`, fullPage: true });
});
