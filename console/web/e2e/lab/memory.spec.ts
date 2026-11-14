// Memory on the console (Goal 41, M2 slice 2.2g): the checks of the old page's app/e2e/memory.spec.ts. The same notice
// read again after its fix is shown as handled, with the day of the proof and the servers it was fixed on, and starts no
// new task. It runs after the main fix (lab/e2e.sh runs it at step 5b), against the same lab servers, and it reads only:
// the console writes no log line for a read, so nothing is approved and nothing is recorded. DF_E2E_FILE is the notice
// (default: the lab table; lab/e2e.sh passes the main fix's file). DF_E2E_EXPECT names the fixes that must be shown as
// handled (default: sudo). DF_E2E_MEMORY=1 runs it; DF_E2E_ALL_HANDLED=1 also expects that nothing new is left to do.
// DF_E2E_LAB=1 comes from lab/e2e.sh.
import { expect, test } from '@playwright/test';
import { auditLine, field, fromLab, LAB, linesOf, readNotice, SCENARIOS, SHOTS, signedIn } from './kit.ts';

const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : `${SCENARIOS}/lab-advisory.csv`;
const expected = (process.env.DF_E2E_EXPECT ?? 'sudo').split(',').filter(Boolean);
const allHandled = !!process.env.DF_E2E_ALL_HANDLED;

test.skip(!LAB || !process.env.DF_E2E_MEMORY, 'Set DF_E2E_LAB=1 and DF_E2E_MEMORY=1 to run against the lab.');

test('lab: the same notice again is shown as handled, with date and proof, and starts no new task', async ({
  browser,
}) => {
  test.setTimeout(10 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE and the bridge answers as its own role. The old page printed "2 lab servers online"; the
  //    console has no server list, and the handled lines below count the servers of the earlier fix ("on 2 servers").
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });
  // The lines that the old page counted on its Audit tab ("✅ Approved" and "♻️ Already handled").
  const approved = await linesOf(ben, 'approved');
  const handled = await linesOf(ben, 'handled');

  // 2. The same notice: its rows are handled before, each with the package, its CVE numbers, the servers and the day of
  //    the proof. No fix is offered, so no new task starts.
  const drawer = await readNotice(ben, file);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, '♻️ Handled before 1')).toBeVisible({ timeout: 120_000 });
  for (const name of expected)
    await expect(found).toContainText(new RegExp(`${name} \\(.+\\) on 2 servers: handled before on `));
  await expect(field(found, '🩹 Fix')).toHaveText('0');
  for (const name of expected) await expect(found).not.toContainText(`${name} → `); // no new task
  if (allHandled) {
    // The old page's heading "Already handled. Nothing new to do": the console's state says the same here, and there is
    // nothing to record, to ask or to confirm (the exact heading is a gap in docs/FUTURE.md).
    await expect(field(found, 'State')).toHaveText('Nothing to fix');
    await expect(drawer.getByRole('button', { name: /^Record it|^Ask to fix|^Confirm:/ })).toHaveCount(0);
  }
  await ben.screenshot({ path: `${SHOTS}/c-m1-already-handled.png`, fullPage: true });

  // 3. The proof of the earlier fix is one click away: on the console it is the Audit line of that fix, and its proof
  //    drawer. (The handled line of the drawer has no "Open proof" button yet: a gap in docs/FUTURE.md.)
  const line = await auditLine(ben, /servers? fixed and checked/);
  await line.getByRole('button').first().click();
  const proof = ben.getByRole('dialog');
  await expect(field(proof, 'Proof')).toContainText('servers fixed and checked again');
  await ben.screenshot({ path: `${SHOTS}/c-m2-proof.png`, fullPage: true });
  await ben.keyboard.press('Escape');
  await expect(proof).toBeHidden();

  // 4. One task, one record: the read approved nothing and wrote nothing. (The old page wrote one "already handled"
  //    line for the drop, and opened the reply page for the sender of that notice: both are gaps in docs/FUTURE.md.)
  expect(await linesOf(ben, 'approved')).toBe(approved);
  expect(await linesOf(ben, 'handled')).toBe(handled);
  await ben.goto('/audit');
  await ben.screenshot({ path: `${SHOTS}/c-m3-audit.png`, fullPage: true });
});
