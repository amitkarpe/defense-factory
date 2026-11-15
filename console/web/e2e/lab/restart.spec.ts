// The restart fix on real lab servers, on the console (Goal 41, M2 slice 2.2h): the restart run of the old page's
// app/e2e/lab.spec.ts. lab/e2e.sh runs that spec twice; this is the second run (DF_E2E_GROUPS=kernel, with DF_E2E_FILE,
// DF_E2E_EXPECT and DF_E2E_AGENT unset): the lab's table notice, the kernel fix asked for alone, a manager's approval,
// two servers restarted one at a time, and the proof on the Audit line. Ben reads the notice and asks, Mei approves.
// Runs only from lab/e2e.sh (DF_E2E_LAB=1 and DF_E2E_GROUPS). DF_E2E_SHOTS is the run's own folder (OUT/restart).
import { expect, test } from '@playwright/test';
import {
  approveNewest,
  auditIds,
  auditLine,
  field,
  fromLab,
  LAB,
  note,
  readNotice,
  SCENARIOS,
  SHOTS,
  signedIn,
} from './kit.ts';

const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : `${SCENARIOS}/lab-advisory.csv`;
const expected = (process.env.DF_E2E_EXPECT ?? '').split(',').filter(Boolean);
// The packages that this run asks for alone: the kernel, whose fix takes effect only after a restart.
const only = (process.env.DF_E2E_GROUPS ?? '').split(',').filter(Boolean);

test.skip(
  !LAB || !only.length,
  'Set DF_E2E_LAB=1 and DF_E2E_GROUPS=<packages> to run against the lab (lab/e2e.sh does, with kernel).',
);

test('lab: the restart fix asked for alone, one server at a time, with the proof on the Audit line', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. Real servers, and every approval in this run is a test approval. The old page printed "2 lab servers online"
  //    with "open findings"; the console has no server list, and the match's own count (2) is the same fact.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

  // 2. The real match: the old page's "2 servers need a fix". A restart fix is offered apart and starts unticked.
  const drawer = await readNotice(ben, file);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  for (const name of expected) await expect(found).toContainText(new RegExp(`${name} → \\S+ on 2 servers`));
  // A table needs no AI reader: the old page showed no agent note, and the drawer has no AI reader line.
  await expect(field(found, 'AI reader')).toHaveCount(0);

  // The lines of earlier fixes have the same words: the new line is the one that is not here yet.
  const mei = await signedIn(browser, 'Mei Lin');
  const known = await auditIds(mei, /servers? fixed and checked/);

  // 3. Record it, and ask for the restart fix alone: the old page's "None", then the kernel. The console lists the
  //    groups a notice offers only after it is recorded, so the old card's unticked restart fix is read here.
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  const kernel = drawer.getByRole('checkbox', { name: /^kernel → / });
  if (await kernel.count()) await expect(kernel).not.toBeChecked();
  for (const box of await drawer.getByRole('checkbox').all()) await box.uncheck();
  for (const name of only) await drawer.getByRole('checkbox', { name: new RegExp(`^${name} → `) }).check();
  const asked = only.length === 1 ? 'Ask to fix 1 group' : `Ask to fix ${only.length} groups`;
  await expect(drawer.getByRole('button', { name: asked })).toBeEnabled();
  await drawer.getByRole('button', { name: asked }).click();
  await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await ben.screenshot({ path: `${SHOTS}/c-r1-restart-ask.png`, fullPage: true });

  // 4. Mei approves once. The bridge restarts one server at a time, waits for the kernel it needs, and checks the
  //    version; the servers' restarting is read in the bridge log by lab/e2e.sh itself.
  await approveNewest(mei);
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await mei.screenshot({ path: `${SHOTS}/c-r2-running.png`, fullPage: true });

  // 5. The proof and the audit, from the log on disk: the Audit line of the fix, read again until it is there (the old
  //    page waited 35 minutes for it).
  const line = await auditLine(mei, /servers? fixed and checked/, undefined, known);
  await expect(line).toContainText('2 of 2 servers fixed and checked');
  await line.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Done by')).toContainText('AWS Systems Manager, fixed command');
  if (process.env.DF_E2E_AGENT) await expect(proof).toContainText('🤖 ');
  await mei.screenshot({ path: `${SHOTS}/c-r3-proof.png`, fullPage: true });

  // 6. The log is on disk, not in the page (the old page's reload): a fresh load of the Audit page reads the same line,
  //    and its approval is still the test approval of an agent.
  await mei.goto('/audit');
  const again = await auditLine(mei, /servers? fixed and checked/);
  await again.getByRole('button').first().click();
  await expect(field(mei.getByRole('dialog'), 'Approval')).toHaveText(
    'Test approval by agent. Not a human approval.',
  );
  await mei.screenshot({ path: `${SHOTS}/c-r4-audit.png`, fullPage: true });

  // The reply for the sender of the notice (the old spec's step 4b, and its PDF) has no console home yet: a gap in
  // docs/FUTURE.md (rows 43 and 45), not a silent skip. Nothing of it is checked here.
});
