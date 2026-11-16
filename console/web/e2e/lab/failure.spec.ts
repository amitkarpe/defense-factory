// The failure path on real lab servers, on the console (Goal 41, M2 slice 2.3a): the checks of the old page's
// app/e2e/failure.spec.ts. One fix fails on purpose on the first server (lab/lab.sh fault a '<DF_E2E_FAIL>'): the run
// stops, the second server is not touched, and the change that was confirmed is taken back and checked. Runs only from
// lab/e2e.sh (DF_E2E_LAB=1 and DF_E2E_FAILURE=1, with no DF_E2E_FILE). The working fix must come before the broken one,
// or nothing would change before the failure.
//
// The proof lists what changed on each server (Goal 42, M2 slice 2.1: "Changed and checked", "Did not complete" and
// "Not touched"), so the old review page's block has a console home. What the console cannot do yet, named here rather
// than skipped (docs/FUTURE.md row 49):
// - The "Roll back" button and its "Yes, roll back": no console control. The spec asks for the roll-back through the
//   console's own command route, as the page would, and a manager approves it on the Approvals page, so the roll-back
//   still runs, is checked, and the lab is left as it was (lab/e2e.sh reads the versions back after this step).
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  field,
  fromLab,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  SERVER,
  server,
  SHOTS,
  signedIn,
} from './kit.ts';

const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : `${SCENARIOS}/lab-advisory.csv`;
const ok = process.env.DF_E2E_OK ?? 'curl-minimal';
const fail = process.env.DF_E2E_FAIL ?? 'sudo';
const A = server('a');
const B = server('b');
/** A new idempotency key for one ask, as the page's own door makes one for each click. */
const askHeaders = (): Record<string, string> => ({
  'x-df-console': 'page',
  'idempotency-key': randomUUID().replaceAll('-', ''),
});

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

  // 3. Mei approves once. The broken fix stops the run on the first server; the console says it stopped, names both
  //    servers that are not fixed, and says that a person looks (the old page's "Stopped. Not everything was fixed":
  //    FUTURE row 60). The second half of the match is the run without a stopped batch, whose own note names the server.
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const stopped = note(
    mei,
    new RegExp(
      `The fix (stopped before every server was done: ${A}, ${B} not fixed|ended: 0 of 2 servers fixed)`,
    ),
  );
  await expect(stopped).toBeVisible({ timeout: 10 * 60_000 });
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
  await mei.screenshot({ path: `${SHOTS}/c-f2b-proof.png`, fullPage: true });

  // 5. The roll-back: no console control yet (FUTURE row 49), so the ask goes through the console's own command route,
  //    as the page's door would send it, and the manager approves it in Approvals.
  const asked = await ben.request.post(`${SERVER}/v1/operations/commands/fix-rollback`, {
    headers: askHeaders(),
    data: { input: { entryId } },
  });
  const askAnswer = await asked.text();
  expect(asked.status(), askAnswer).toBe(200);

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

  // 7. It cannot be asked twice: a second ask is refused at the manager's approval, with the bridge's own words.
  const again = await ben.request.post(`${SERVER}/v1/operations/commands/fix-rollback`, {
    headers: askHeaders(),
    data: { input: { entryId } },
  });
  const againAnswer = await again.text();
  expect(again.status(), againAnswer).toBe(200);
  const second = JSON.parse(againAnswer) as { command: { id: string } };
  const refused = await mei.request.post(`${SERVER}/v1/operations/approvals/fix-rollback`, {
    headers: askHeaders(),
    data: { command: second.command.id },
  });
  const refusedAnswer = (await refused.json()) as {
    command: { state: string; result?: { error?: string } | null };
  };
  expect(refused.status(), JSON.stringify(refusedAnswer)).toBe(200);
  expect(refusedAnswer.command.state).toBe('failed');
  expect(refusedAnswer.command.result?.error ?? '').toMatch(/no roll-back to run/i);
  await mei.screenshot({ path: `${SHOTS}/c-f4-audit.png`, fullPage: true });
});
