// The four-server loop on the console (Goal 41, M3 slice 3.6): the checks of the old page's app/e2e/loop.spec.ts.
// lab/e2e.sh runs it three times, with the faults planted between the runs: DF_E2E_LOOP=batches (a bind fix in three
// batches, each with a health check, and the scanner's learned timing), gone (server b is not healthy after its wget
// fix; its package roll-back fails because the earlier version is gone, and the snapshot takes it back) and restart
// (a kernel fix restarts server c; it is not healthy after it, and the snapshot takes it back to the earlier kernel).
// Ben (ops) reads the notice and asks; Mei (manager), who did not ask, approves the fix and each roll-back (M5).
//
// What the console cannot do yet, named here rather than skipped (docs/FUTURE.md row 64):
// - The old result screen ("Fixed and checked again" / "Stopped. Not everything was fixed", "A server was not healthy
//   after the fix.", "N of 4 servers are on the safe version." and "Still open"), and its "Open the proof page" button
//   with the "Proof of fix" page and its PDF (rows 49, 51 and 60 hold the same gap for the failure path and the fleet).
// - The "What changed on each server" block with the `health-stop` line, `roll-back-offer`, `roll-back-result` and the
//   "Roll back" / "Yes, roll back" controls (row 49). This spec asks each roll-back through the console's own command
//   route, as the failure port does, and a manager approves it on Approvals.
// - The proof's per-batch list drawn on the page (row 63): the batches are on the fix's Audit line (`proof.batches`),
//   and this spec reads the same `batchLines` words from there.
// Every count and word of the old spec is kept from the fix's own proof: its batches and their health checks, the sick
// server and its fault, the offered snapshot, each roll-back note, the returned package and the still-open servers.
import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { batchLines, batchPlanText, type Batch } from '../../../../app/src/core/batches.ts';
import { summarize, type Proof, type Undo } from '../../../../app/src/core/ledger.ts';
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

const part = process.env.DF_E2E_LOOP ?? '';
const A = server('a'),
  B = server('b'),
  C = server('c'),
  D = server('d');

/** One line of the log, as the Audit page's own route gives it. A fix run is an "approved" line. */
interface Line {
  id: string;
  kind: string;
  what: string;
  outcome: string;
  proof?: Proof;
}

test.skip(!LAB, 'Set DF_E2E_LAB=1 to run against the lab (lab/e2e.sh does).');

/** A new idempotency key for one ask, as the page's own door makes one for each click. */
const askHeaders = (): Record<string, string> => ({
  'x-df-console': 'page',
  'idempotency-key': randomUUID().replaceAll('-', ''),
});

/**
 * The old page waited while the scanner was behind and dropped the file again. The drawer says the same thing, so this
 * reads the notice again after a wait, up to 30 times (22 minutes: the scanner can be half an hour behind).
 */
async function readWhenScannerReady(page: Page, file: string): Promise<Locator> {
  for (let i = 0; i < 30; i++) {
    const drawer = await readNotice(page, file);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    if (!(await field(found, 'The scanner').count())) return drawer;
    await page.waitForTimeout(45_000);
  }
  throw new Error('The scanner is still behind after 30 reads. A lab server does not agree.');
}

/** The log line with this id, from the Audit page's own route. */
async function line(page: Page, id: string, kind = 'approved'): Promise<Line> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?kind=${kind}&limit=200`);
  if (answer.status() !== 200) throw new Error(`The log's ${kind} lines: ${answer.status()}.`);
  const found = ((await answer.json()) as { data: Line[] }).data.find((e) => e.id === id);
  if (!found) throw new Error(`The ${kind} line is not in the log.`);
  return found;
}

/** The proof of one line, once it is in the log. */
async function proofOf(page: Page, id: string, kind = 'approved'): Promise<Proof> {
  const found = await line(page, id, kind);
  if (!found.proof) throw new Error(`The ${kind} line ${id} has no proof.`);
  return found.proof;
}

/** Opens one Audit line's detail drawer, where the console shows the proof. */
async function openLine(page: Page, id: string): Promise<Locator> {
  await page.goto('/audit');
  const row = page.locator(`[role="row"][data-row="${id}"]`);
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  return drawer;
}

/** Asks for the roll-back through the console's own command route, as the failure port does (no button: row 49). */
async function askRollback(page: Page, entryId: string): Promise<void> {
  const answer = await page.request.post(`${SERVER}/v1/operations/commands/fix-rollback`, {
    headers: askHeaders(),
    data: { input: { entryId } },
  });
  const text = await answer.text();
  expect(answer.status(), text).toBe(200);
}

/** One line of a batch, as the old proof page wrote it: "a, b: ✅ Fixed, healthy.". */
const batchText = (batch: Batch): string[] =>
  batchLines(batch).map((line) => `${line.servers.join(', ')}: ${line.label}.`);

/** The old page's offer for a package change: "server: wget back to 1.21.3-1.amzn2023.0.4". */
const packageOffer = (undo: Undo): string =>
  `${undo.server}: ${undo.packages.map((k) => `${k.name} back to ${k.from}`).join(', ')}`;

/** The old page's offer for a whole server: "server: the whole server back to the disk snapshot taken before the fix
 * (wget back to ...)". The console does not draw it yet; the proof holds the same offer (row 64). */
const snapshotOffer = (undo: Undo): string =>
  `${undo.server}: the whole server back to the disk snapshot taken before the fix (${undo.packages
    .map((k) => `${k.name} back to ${k.from}`)
    .join(', ')})`;

/** The old page's line for a returned package: "wget: rolled back to 1.21.3-1.amzn2023.0.4". */
const rolledBackText = (proof: Proof, pkg: string): string => {
  const result = proof.results.find((r) => r.pkg === pkg && r.status === 'rolled-back');
  if (!result) throw new Error(`No ${pkg} result was rolled back.`);
  const from = [...new Set((result.change?.packages ?? []).map((k) => k.from))].join(', ');
  return `${result.pkg}: rolled back to ${from}`;
};

test.describe('lab: batches and learned timing', () => {
  test.skip(part !== 'batches', 'lab only: set DF_E2E_LOOP=batches');

  test('a fix on four servers runs in three batches, each with a health check; the scanner timing is learned from the log', async ({
    browser,
  }) => {
    test.setTimeout(90 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    const mei = await signedIn(browser, 'Mei Lin');
    // 1. Real servers, and every approval in this run is a test approval. The old page printed "4 lab servers online";
    //    the console has no server list, and the notice's own count (4) is the same fact.
    await ben.goto('/');
    await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

    // 2. The timing of the scanner, learned from the earlier fixes in the log. The old card's `earned-timing` is the
    //    Automation page's "Scanner timing" field, from the same core (`timingLine`).
    await ben.goto('/automation');
    const pkg = ben.getByRole('row').filter({ hasText: 'Package update, no restart' });
    await pkg.getByRole('button').first().click();
    const timing = field(ben.getByRole('dialog'), 'Scanner timing');
    await expect(timing).toContainText('Scanner timing, learned: the scanner usually agrees', {
      timeout: 60_000,
    });
    await ben.screenshot({ path: `${SHOTS}/c-l1-learned-timing.png`, fullPage: true });
    await ben.keyboard.press('Escape');
    await expect(ben.getByRole('dialog')).toBeHidden();

    // 3. One notice, four servers. The old page said how the fix would run; the console draws no plan yet (row 63), so
    //    the same words come from the plan's own function, and the proof below shows the three batches it names.
    const drawer = await readWhenScannerReady(ben, `${SCENARIOS}/loop-batches-notice.csv`);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    await expect(field(found, 'Servers that need a fix')).toHaveText('4');
    expect(batchPlanText(4)).toBe(
      '4 servers in 3 batches: the first server alone, then 2 servers, then 1 server, with a health check after each batch',
    );

    // 4. Ben asks; Mei, who did not ask, approves. The bridge runs the fixed command through Systems Manager.
    const known = await auditIds(mei, /4 of 4 servers fixed and checked/);
    await askToFix(ben);
    await approveNewest(mei, 'Fix a notice');
    await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
    await expect(note(mei, 'The fix ran: 4 servers fixed and healthy.')).toBeVisible({
      timeout: 35 * 60_000,
    });
    await mei.screenshot({ path: `${SHOTS}/c-l2-running-in-batches.png`, fullPage: true });

    // 5. The proof lists the batches: the first server alone, then two, then the last one. Each passed its health
    //    check, and all four servers are fixed and checked again. (The old "Fixed and checked again" is the proof's
    //    own count here; the result screen is row 64.)
    const fixLine = await auditLine(mei, /4 of 4 servers fixed and checked/, 35 * 60_000, known);
    const fixId = await fixLine.getAttribute('data-row');
    if (!fixId) throw new Error('The fix line has no log id.');
    const proof = await proofOf(mei, fixId);
    expect(summarize(proof.results)).toMatchObject({ fixed: 4, total: 4 });
    const batches = proof.batches ?? [];
    expect(batches).toHaveLength(3);
    expect(batches[0]?.servers).toEqual([A]);
    expect(batches[1]?.servers).toEqual([B, C]);
    expect(batches[2]?.servers).toEqual([D]);
    for (const batch of batches) expect(batch.state).toBe('healthy');
    expect(batchText(batches[0]!)).toEqual([`${A}: ✅ Fixed, healthy.`]);
    expect(batchText(batches[1]!)).toEqual([`${B}, ${C}: ✅ Fixed, healthy.`]);
    expect(batchText(batches[2]!)).toEqual([`${D}: ✅ Fixed, healthy.`]);
    const proofDrawer = await openLine(mei, fixId);
    await expect(field(proofDrawer, 'Proof')).toHaveText('4 of 4 servers fixed and checked again.');
    await mei.screenshot({ path: `${SHOTS}/c-l3-proof-batches.png`, fullPage: true });
    await mei.keyboard.press('Escape');

    // 6. The scanner agrees, and the proof shows the measured time next to what is usual for this type of fix. The
    //    bridge writes it on the same line; a fresh read of the line is the old page's refresh.
    await expect(async () => {
      const now = await proofOf(mei, fixId);
      expect(now.scanner?.state).toBe('agrees');
      expect(now.scanner?.note).toMatch(
        /The scanner agrees, (\d+ seconds|about \d+ minutes) after the fix\./,
      );
      expect(now.scanner?.note).toContain('Usual for this type of fix:');
    }).toPass({ timeout: 45 * 60_000, intervals: [15_000] });
    const scanner = await openLine(mei, fixId);
    await expect(field(scanner, 'Second check')).toContainText(
      /The scanner agrees, (\d+ seconds|about \d+ minutes) after the fix\./,
    );
    await expect(field(scanner, 'Second check')).toContainText('Usual for this type of fix:');
    await mei.screenshot({ path: `${SHOTS}/c-l4-scanner-usual.png`, fullPage: true });
    // The old proof's PDF has no console home: row 51.
  });
});

test.describe('lab: health stop, the earlier version is gone, snapshot', () => {
  test.skip(part !== 'gone', 'lab only: set DF_E2E_LOOP=gone');

  test('a server is not healthy after its fix: the run stops; the package roll-back fails; the snapshot takes the server back', async ({
    browser,
  }) => {
    test.setTimeout(75 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    const mei = await signedIn(browser, 'Mei Lin');
    await ben.goto('/');
    await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

    const drawer = await readWhenScannerReady(ben, `${SCENARIOS}/loop-gone-notice.csv`);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    await expect(field(found, 'Servers that need a fix')).toHaveText('4');

    const known = await auditIds(mei, /Stopped\. 3 of 4 servers fixed/);
    await askToFix(ben);
    await approveNewest(mei, 'Fix a notice');
    await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
    await expect(note(mei, new RegExp(`The fix stopped: ${B} not healthy after the fix`))).toBeVisible({
      timeout: 35 * 60_000,
    });

    // 1. Batch 1 (server a) is healthy. In batch 2 the fix works on b and c, but b is not healthy after it. Server d is
    //    not touched. The console's note names the stop; the proof holds the batch, the fault and the untouched server.
    const fixLine = await auditLine(mei, /Stopped\. 3 of 4 servers fixed/, 35 * 60_000, known);
    const fixId = await fixLine.getAttribute('data-row');
    if (!fixId) throw new Error('The fix line has no log id.');
    const stopped = await proofOf(mei, fixId);
    expect(summarize(stopped.results)).toMatchObject({ fixed: 3, total: 4 });
    const stoppedBatches = stopped.batches ?? [];
    expect(stoppedBatches).toHaveLength(3);
    expect(stoppedBatches[0]?.state).toBe('healthy');
    expect(stoppedBatches[1]?.state).toBe('unhealthy');
    expect(stoppedBatches[1]?.sick).toEqual([B]);
    expect(stoppedBatches[1]?.note).toContain(
      `${B}: A service failed after the fix: df-planted-fault.service.`,
    );
    expect(batchText(stoppedBatches[1]!)).toEqual([
      `${B}: ⚠️ Fixed, but not healthy.`,
      `${C}: ✅ Fixed, healthy.`,
    ]);
    expect(stoppedBatches[2]?.state).toBe('not-started');
    const untouched = stopped.results.find((r) => r.server === D);
    expect(untouched?.status).toBe('not-started');
    expect(untouched?.note).toContain('Not touched');
    const offer = (stopped.undo ?? []).find((u) => u.state === 'offered');
    if (!offer) throw new Error('The stopped fix offers no roll-back.');
    expect(offer.how).toBeUndefined();
    expect(packageOffer(offer)).toMatch(new RegExp(`^${B}: wget back to `));
    await mei.screenshot({ path: `${SHOTS}/c-l5-health-stop.png`, fullPage: true });

    // 2. The package roll-back runs once and fails: the earlier version cannot be installed again. The proof then
    //    offers the snapshot of the whole server, which restarts once.
    const knownFail = await auditIds(
      mei,
      /The roll-back did not complete\. 1 server can go back to the snapshot/,
    );
    await askRollback(ben, fixId);
    await approveNewest(mei, 'Roll back a fix');
    await expect(
      note(mei, 'Approved. The roll-back started on the bridge; Audit shows when it ends.'),
    ).toBeVisible({ timeout: 60_000 });
    const failed = await auditLine(
      mei,
      /The roll-back did not complete\. 1 server can go back to the snapshot/,
      20 * 60_000,
      knownFail,
    );
    await expect(failed).toContainText('The roll-back did not complete');
    const afterFail = await proofOf(mei, fixId);
    const failedUndo = (afterFail.undo ?? []).find((u) => u.state === 'failed');
    expect(failedUndo?.note).toBe(
      'The roll-back did not complete: the server cannot get the earlier version any more. It was not tried again.',
    );
    const snapshot = (afterFail.undo ?? []).find((u) => u.state === 'offered' && u.how === 'snapshot');
    if (!snapshot) throw new Error('The failed roll-back offers no snapshot.');
    expect(snapshotOffer(snapshot)).toMatch(
      new RegExp(`^${B}: the whole server back to the disk snapshot taken before the fix \\(wget back to `),
    );
    const failedId = await failed.getAttribute('data-row');
    if (!failedId) throw new Error('The roll-back line has no log id.');
    const failedDrawer = await openLine(mei, failedId);
    await expect(field(failedDrawer, 'Roll-back 1')).toContainText(
      'the server cannot get the earlier version any more',
    );
    await mei.screenshot({ path: `${SHOTS}/c-l6-undo-failed-snapshot-offered.png`, fullPage: true });
    await mei.keyboard.press('Escape');

    // 3. The snapshot roll-back: the server goes back, restarts once, and the earlier version is read back.
    const knownBack = await auditIds(mei, /Rolled back and checked on 1 server/);
    await askRollback(ben, fixId);
    await approveNewest(mei, 'Roll back a fix');
    await expect(
      note(mei, 'Approved. The roll-back started on the bridge; Audit shows when it ends.'),
    ).toBeVisible({ timeout: 60_000 });
    const back = await auditLine(mei, /Rolled back and checked on 1 server/, 25 * 60_000, knownBack);
    const after = await proofOf(mei, fixId);
    const snapshotDone = (after.undo ?? []).find((u) => u.state === 'done' && u.how === 'snapshot');
    expect(snapshotDone?.note).toMatch(
      /^The server went back to the snapshot taken before the fix, and restarted once\. Checked: wget is .+ again\.$/,
    );
    expect((after.undo ?? []).filter((u) => u.state === 'offered')).toHaveLength(0);
    expect(rolledBackText(after, 'wget')).toMatch(/^wget: rolled back to /);
    // Validation #75: the result screen and "Still open" follow the roll-back. b is open again with its CVE, next to d.
    expect(summarize(after.results)).toMatchObject({ fixed: 2, total: 4 });
    expect(after.openItems.some((o) => o.startsWith(`${B}: wget. Rolled back: `))).toBe(true);
    expect(after.openItems.some((o) => o.startsWith(`${D}: wget.`))).toBe(true);
    const afterDrawer = await openLine(mei, fixId);
    await expect(field(afterDrawer, 'Proof')).toHaveText('2 of 4 servers fixed and checked again.');
    await expect(afterDrawer).toContainText(`${B}: wget. Rolled back: `);
    await expect(afterDrawer).toContainText(`${D}: wget.`);
    await expect(field(afterDrawer, 'Roll-back 2')).toContainText(
      'went back to the snapshot taken before the fix',
    );
    await mei.screenshot({ path: `${SHOTS}/c-l7-back-to-snapshot.png`, fullPage: true });
    await mei.keyboard.press('Escape');

    // 4. Audit: the roll-back line, and the batches on its proof say where the run stopped. The old page's
    //    "↩️ Roll-back approved" title is the console's rollback line (row 64).
    await expect(back).toContainText('Roll back');
    const backId = await back.getAttribute('data-row');
    if (!backId) throw new Error('The snapshot roll-back line has no log id.');
    const review = await proofOf(mei, backId, 'rollback');
    const rollbackDrawer = await openLine(mei, backId);
    await expect(field(rollbackDrawer, 'Proof')).toHaveText('2 of 4 servers fixed and checked again.');
    const auditBatches = review.batches ?? [];
    expect(auditBatches).toHaveLength(3);
    expect(auditBatches[0]?.state).toBe('healthy');
    expect(auditBatches[1]?.state).toBe('unhealthy');
    expect(batchText(auditBatches[1]!)).toEqual([
      `${B}: ⚠️ Fixed, but not healthy.`,
      `${C}: ✅ Fixed, healthy.`,
    ]);
    expect(auditBatches[2]?.state).toBe('not-started');
    await mei.screenshot({ path: `${SHOTS}/c-l8-proof-stopped.png`, fullPage: true });
  });
});

test.describe('lab: a restart fix goes back to the snapshot', () => {
  test.skip(part !== 'restart', 'lab only: set DF_E2E_LOOP=restart');

  test('a kernel fix restarts a server; it is not healthy after it; the snapshot takes it back to the earlier kernel', async ({
    browser,
  }) => {
    test.setTimeout(75 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    const mei = await signedIn(browser, 'Mei Lin');
    await ben.goto('/');
    await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

    const drawer = await readWhenScannerReady(ben, `${SCENARIOS}/loop-restart-notice.csv`);
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    // Only c and d are left on the old kernel: step 4r already put the new kernel on a and b. So the restart fix is on 2
    // servers, c is fixed but not healthy, and d is not touched (the old page said "servers need a fix" with no number).
    await expect(field(found, 'Servers that need a fix')).toHaveText('2');

    // The old page's "None", then "Include kernel": a restart group starts unticked on the console, so a person ticks
    // it on purpose. The old page's Approve fix is Ben's ask and Mei's approval (M5).
    const known = await auditIds(mei, /Stopped\. 1 of 2 servers fixed/);
    await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
    await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
    const kernel = drawer.getByRole('checkbox', { name: /^kernel → / });
    await expect(kernel).not.toBeChecked();
    for (const box of await drawer.getByRole('checkbox').all()) await box.uncheck();
    await kernel.check();
    await drawer.getByRole('button', { name: 'Ask to fix 1 group' }).click();
    await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
    await approveNewest(mei, 'Fix a notice');
    await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
    await expect(note(mei, new RegExp(`The fix stopped: ${C} not healthy after the fix`))).toBeVisible({
      timeout: 45 * 60_000,
    });

    // 1. Server c has the new kernel and restarted, but one service failed after it. The run stops; server d is not
    //    touched. A restart fix has no package roll-back: the offer is the snapshot.
    const fixLine = await auditLine(mei, /Stopped\. 1 of 2 servers fixed/, 45 * 60_000, known);
    const fixId = await fixLine.getAttribute('data-row');
    if (!fixId) throw new Error('The fix line has no log id.');
    const stopped = await proofOf(mei, fixId);
    const cResult = stopped.results.find((r) => r.server === C && r.pkg === 'kernel');
    expect(cResult?.status).toBe('fixed');
    const dResult = stopped.results.find((r) => r.server === D);
    expect(dResult?.status).toBe('not-started');
    expect(dResult?.note).toContain('Not touched');
    const sick = (stopped.batches ?? []).find((b) => b.sick?.includes(C));
    expect(sick?.state).toBe('unhealthy');
    expect(sick?.note).toContain(`${C}: A service failed after the fix: df-planted-fault.service.`);
    const offer = (stopped.undo ?? []).find((u) => u.state === 'offered' && u.how === 'snapshot');
    if (!offer) throw new Error('The stopped restart fix offers no snapshot.');
    expect(snapshotOffer(offer)).toMatch(
      new RegExp(`^${C}: the whole server back to the disk snapshot taken before the fix \\(kernel back to `),
    );
    await mei.screenshot({ path: `${SHOTS}/c-l9-restart-not-healthy.png`, fullPage: true });

    // 2. Back to the snapshot: the earlier kernel is read back from the server.
    const knownBack = await auditIds(mei, /Rolled back and checked on 1 server/);
    await askRollback(ben, fixId);
    await approveNewest(mei, 'Roll back a fix');
    await expect(
      note(mei, 'Approved. The roll-back started on the bridge; Audit shows when it ends.'),
    ).toBeVisible({ timeout: 60_000 });
    await auditLine(mei, /Rolled back and checked on 1 server/, 25 * 60_000, knownBack);
    const after = await proofOf(mei, fixId);
    const snapshotDone = (after.undo ?? []).find((u) => u.state === 'done' && u.how === 'snapshot');
    expect(snapshotDone?.note).toMatch(
      /^The server went back to the snapshot taken before the fix, and restarted once\. Checked: kernel is .+ again\.$/,
    );
    expect(rolledBackText(after, 'kernel')).toMatch(/^kernel: rolled back to /);
    expect((after.undo ?? []).filter((u) => u.state === 'offered')).toHaveLength(0);
    const afterDrawer = await openLine(mei, fixId);
    await expect(field(afterDrawer, 'Roll-back 1')).toContainText(
      'went back to the snapshot taken before the fix',
    );
    await mei.screenshot({ path: `${SHOTS}/c-l10-restart-rolled-back.png`, fullPage: true });
  });
});
