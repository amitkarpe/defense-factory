// Earned automation on the console (Goal 41, M3 slice 3.5): the checks of the old page's
// app/e2e/earned.spec.ts. Each fix type has a record from the log; a manager promotes the no-restart package type;
// one fix of that type that does not complete demotes it at once, by itself.
//
// The console's second look is not the old card's: Ben (ops) asks, and Mei (manager), who did not ask, decides in
// Requests (M5). The console also never starts a fix by itself (recording a notice writes no auto run, PR #270), so
// the vim fix and the planted bind failure run through Approvals, and the failed bind run demotes the type.
//
// What the console cannot do yet, named here rather than skipped (docs/FUTURE.md row 62):
// - the automatic start with no Approve, its banner and the missing Approve button (the old step 4);
// - the proof's "Nobody. No Approve: promoted fix type" and "This fix started with no Approve." fields (step 5);
// - the two "⚡ Ran with no Approve" Audit lines (step 9).
// The console always asks a manager for a fix, so those three cannot be produced from its page. The old page's
// "no Promote button after a demotion" is the row's state ("Earning") on the console; the bridge still refuses a
// promotion of a record that is not clean.
import { expect, test, type Page } from '@playwright/test';
import { STOPPED_FIX, stoppedFixGaps } from '../acceptance.ts';
import {
  approveNewest,
  askToFix,
  auditIds,
  auditLine,
  field,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  SERVER,
  server,
  SHOTS,
  signedIn,
} from './kit.ts';

const ASKED = 'Asked. A manager who did not ask decides, in Requests.';
const VIM = `${SCENARIOS}/earned-vim-notice.csv`;
const BIND = `${SCENARIOS}/earned-bind-notice.csv`;

/** One fix type, as the Automation page's own route gives it. */
interface FixTypeRow {
  id: string;
  state: string;
  stateText: string;
  streak: number;
  record: string;
  promoted: string;
  demoted: string;
}
/** One line of the log, as the Audit page's own route gives it. */
interface Line {
  id: string;
  kind: string;
  what: string;
  outcome: string;
  proof?: {
    results?: { server: string; status: string; note?: string }[];
    batches?: { servers: string[]; state: string; note?: string }[];
    auto?: unknown;
  };
}

test.skip(
  !LAB || !process.env.DF_E2E_EARNED,
  'Set DF_E2E_LAB=1 and DF_E2E_EARNED=1 to run earned automation in the lab (lab/e2e.sh does).',
);

/** The fix types, as the console's Automation page reads them. */
async function types(page: Page): Promise<FixTypeRow[]> {
  const answer = await page.request.get(`${SERVER}/v1/automation/types`);
  if (answer.status() !== 200) throw new Error(`The console's fix types answer is ${answer.status()}.`);
  return ((await answer.json()) as { data: FixTypeRow[] }).data;
}

/** The log line with this id, from the Audit page's own route. A fix run is an "approved" line. */
async function line(page: Page, id: string): Promise<Line> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?kind=approved&limit=200`);
  if (answer.status() !== 200) throw new Error(`The log's fix lines: ${answer.status()}.`);
  const found = ((await answer.json()) as { data: Line[] }).data.find((e) => e.id === id);
  if (!found) throw new Error("The fix's line is not in the log.");
  return found;
}

/** A manager who did not ask decides the newest request in Requests (the Automation module's own list). */
async function decide(page: Page, what: string): Promise<void> {
  await page.goto('/requests');
  const first = page.locator('[role="row"][data-index="0"]');
  await expect(first).toContainText(what, { timeout: 30_000 });
  await first.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(page.getByText('Approved. It is done; the log has the line.')).toBeVisible({
    timeout: 60_000,
  });
}

test('lab: earned automation. A clean record, a promotion, a fix, and a failed fix that demotes at once', async ({
  browser,
}) => {
  test.setTimeout(75 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');

  // 1. The record of each fix type, on the Automation page. The no-restart type has a clean record; the restart type
  //    can never be promoted. (The old card's data-state and data-streak: the console shows the state and the record.)
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/automation');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Automation');
  const pkg = ben.getByRole('row').filter({ hasText: 'Package update, no restart' });
  const pkgRestart = ben.getByRole('row').filter({ hasText: 'Package update with a restart' });
  await expect(pkg).toContainText('Clean record', { timeout: 60_000 });
  const type = (await types(ben)).find((t) => t.id === 'package');
  if (!type) throw new Error('The console has no package fix type.');
  expect(type.streak).toBeGreaterThanOrEqual(5);
  await expect(pkg).toContainText(
    /fixes in a row from \d+ runs, each read back from the server and confirmed by the scanner/,
  );
  await expect(pkgRestart).toContainText('Always waits for Approve');
  await ben.screenshot({ path: `${SHOTS}/c-e1-record.png`, fullPage: true });

  // 2. The restart type can never be promoted: the console refuses the ask with the bridge's own rule. (The old card
  //    offered no Promote button for it; the console's selection asks, and the server refuses at once.)
  await pkgRestart.getByRole('checkbox').check();
  await ben.locator('[data-action="promote"]').click();
  await expect(note(ben, 'This fix type always waits for Approve.')).toBeVisible({ timeout: 30_000 });

  // 3. An ops engineer asks to promote; nothing changes until a manager who did not ask decides. (The old page's
  //    manager picked their name; the console's roles come from the sign-in.) The manager picks the limit of the
  //    promotion (row 42): 3 servers in one run, not the default 2.
  await pkgRestart.getByRole('checkbox').uncheck();
  await pkg.getByRole('checkbox').check();
  await ben.getByLabel('Servers at most').fill('3');
  await ben.locator('[data-action="promote"]').click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await expect(pkg).toContainText('Clean record');
  await ben.goto('/requests');
  await expect(
    ben.getByRole('row').filter({ hasText: 'Promote: Package update, no restart (up to 3 servers)' }).first(),
  ).toBeVisible({ timeout: 30_000 });
  // Only a manager sees the decision: Ben may ask, and may not promote.
  await expect(ben.locator('[data-action="approve"]')).toHaveCount(0);

  // 4. Mei promotes it. The row says the limit that was asked: 3 servers in one run.
  const mei = await signedIn(browser, 'Mei Lin');
  await decide(mei, 'Promote: Package update, no restart');
  await mei.goto('/automation');
  const promoted = mei.getByRole('row').filter({ hasText: 'Package update, no restart' });
  await expect(promoted).toContainText('Runs with no Approve', { timeout: 60_000 });
  await promoted.getByRole('button').first().click();
  const detail = mei.getByRole('dialog');
  await expect(field(detail, 'Promoted')).toContainText('Mei Lin (Manager)');
  await expect(field(detail, 'Promoted')).toContainText('At most 3 servers in one run.');
  await mei.screenshot({ path: `${SHOTS}/c-e2-promoted.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(detail).toBeHidden();

  // 5. The vim fix. The console asks a manager for every fix, so this is an approved run, not the old page's
  //    automatic one (step 4's "no Approve" is FUTURE row 62). The fix still runs on both servers and is read back.
  const knownVim = await auditIds(mei, /2 of 2 servers fixed and checked/);
  await readNotice(ben, VIM);
  await askToFix(ben);
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const vim = await auditLine(mei, /2 of 2 servers fixed and checked/, 40 * 60_000, knownVim);
  await expect(vim).toContainText('2 of 2 servers fixed and checked');
  await vim.getByRole('button').first().click();
  const vimProof = mei.getByRole('dialog');
  await expect(field(vimProof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await expect(field(vimProof, 'Approved by')).toContainText('Mei Lin (Manager)');
  await expect(field(vimProof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await mei.screenshot({ path: `${SHOTS}/c-e3-fixed.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(vimProof).toBeHidden();

  // 6. The next notice (bind) has its update broken on purpose on server a: the run stops there, and server b is not
  //    touched. The console's note names the stop; the proof holds the batch and each server (the old "b: not
  //    touched"; the run page does not draw it, FUTURE row 49).
  const knownBind = await auditIds(mei, /Stopped\. 0 of 2 servers fixed/);
  await readNotice(ben, BIND);
  await askToFix(ben);
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const stoppedNote = note(mei, /stopped/i);
  await expect(stoppedNote.first()).toBeVisible({ timeout: 40 * 60_000 });
  const noteText = await stoppedNote.first().innerText();
  const stopped = await auditLine(mei, /Stopped\. 0 of 2 servers fixed/, 10 * 60_000, knownBind);
  await stopped.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(proof).toBeVisible();
  const seen = [noteText, await stopped.innerText(), await proof.innerText()].join('\n');
  expect(stoppedFixGaps(seen, server('a'), server('b')), STOPPED_FIX).toEqual([]);
  await mei.keyboard.press('Escape');
  await expect(proof).toBeHidden();
  const stoppedId = await stopped.getAttribute('data-row');
  if (!stoppedId) throw new Error('The stopped fix line has no log id.');
  const bind = await line(mei, stoppedId);
  const b = bind.proof?.results?.find((r) => r.server === server('b'));
  expect(b?.status, 'server b was not touched').toBe('not-started');
  expect(b?.note ?? '').toMatch(/Not touched/i);
  const a = bind.proof?.results?.find((r) => r.server === server('a'));
  expect(a?.status, 'server a did not complete its fix').not.toBe('fixed');
  expect(bind.proof?.batches?.at(-1)?.state).toBe('not-started');
  await mei.screenshot({ path: `${SHOTS}/c-e4-stopped.png`, fullPage: true });

  // 7. That one failure ended the promotion at once. The bridge wrote the line by itself; the count is 0 again.
  await mei.goto('/automation');
  await expect(promoted).toContainText('Earning', { timeout: 60_000 });
  const demoted = (await types(mei)).find((t) => t.id === 'package');
  if (!demoted) throw new Error('The console has no package fix type after the failure.');
  expect(demoted.streak).toBe(0);
  expect(demoted.demoted).toContain('Defense Factory, by itself');
  expect(demoted.demoted).toContain('did not complete');
  await promoted.getByRole('button').first().click();
  await expect(field(mei.getByRole('dialog'), 'Demoted')).toContainText('Defense Factory, by itself');
  await expect(field(mei.getByRole('dialog'), 'Demoted')).toContainText('did not complete');
  await mei.screenshot({ path: `${SHOTS}/c-e5-demoted.png`, fullPage: true });
  await mei.keyboard.press('Escape');

  // 8. Every console fix waits for a manager, so reading the same notice again cannot start one: it is recorded, and
  //    then it waits for an ask and a manager's approval (the old step 8's "waits for Approve again"). The automatic
  //    start itself is FUTURE row 62; the demotion is checked above.
  const again = await readNotice(ben, BIND);
  await again.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  await expect(again.getByRole('button', { name: /^Ask to fix / })).toBeVisible({ timeout: 60_000 });

  // 9. Audit: the promotion with the manager's name, and the demotion by the bridge itself. (The old page's two
  //    "⚡ Ran with no Approve" lines have no console home: FUTURE row 62.)
  const promotion = await auditLine(mei, /starts with no Approve/);
  await expect(promotion).toContainText('TEST approval by agent, as Mei Lin (Manager)');
  const demotion = await auditLine(mei, /waits for Approve again/);
  await expect(demotion).toContainText('Defense Factory, by itself');
  await demotion.getByRole('button').first().click();
  const auditDetail = mei.getByRole('dialog');
  await expect(field(auditDetail, 'Who')).toContainText('Defense Factory, by itself');
  await expect(field(auditDetail, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await mei.screenshot({ path: `${SHOTS}/c-e6-audit.png`, fullPage: true });
});
