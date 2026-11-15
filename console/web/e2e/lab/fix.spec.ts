// The main fix on real lab servers, on the console (Goal 41, M2): the checks of the old page's app/e2e/lab.spec.ts.
// Ben reads the notice and asks to fix it; Mei, a manager who did not ask, approves; the bridge runs the fixed
// command through Systems Manager and reads the versions back; the Audit line holds the proof. Runs only from
// lab/e2e.sh (DF_E2E_LAB=1). DF_E2E_FILE is the notice (default: the lab table); DF_E2E_EXPECT names the fixes it
// must offer; DF_E2E_AGENT=1 also expects the AI agent's summary on the proof. The old page's other run of its spec
// (the restart fix, DF_E2E_GROUPS=kernel) is its own spec here: e2e/lab/restart.spec.ts.
import { expect, test } from '@playwright/test';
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
  SHOTS,
  signedIn,
} from './kit.ts';

const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : `${SCENARIOS}/lab-advisory.csv`;
const expected = (process.env.DF_E2E_EXPECT ?? '').split(',').filter(Boolean);
const only = (process.env.DF_E2E_GROUPS ?? '').split(',').filter(Boolean);

test.skip(!LAB, 'Set DF_E2E_LAB=1 to run against the lab (lab/e2e.sh does).');
// A run for some groups of a notice (the restart fix: the kernel alone) is e2e/lab/restart.spec.ts.
test.skip(
  only.length > 0,
  'DF_E2E_GROUPS: this run is e2e/lab/restart.spec.ts (lab/e2e.sh runs that step there).',
);

test('lab: read, ask, a manager approves, real fix, read-back, proof, audit', async ({ browser }) => {
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. Real servers, and every approval in this run is a test approval.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

  // 2. The real match: the fixes the notice must offer. A restart fix is offered apart (a person plans it).
  const drawer = await readNotice(ben, file);
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('2');
  for (const name of expected) await expect(found).toContainText(new RegExp(`${name} → \\S+ on 2 servers`));
  if (/\.(txt|eml|md|pdf)$/.test(file)) await expect(field(found, 'AI reader')).not.toBeEmpty();
  await ben.screenshot({ path: `${SHOTS}/c2-review.png`, fullPage: true });

  // 3. Ben asks; Mei approves once. The fix runs through Systems Manager and the version is read back.
  // The lines of earlier fixes have the same words: the new line is the one that is not here yet.
  const mei = await signedIn(browser, 'Mei Lin');
  const known = await auditIds(mei, /servers? fixed and checked/);
  await askToFix(ben);
  await approveNewest(mei);
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await mei.screenshot({ path: `${SHOTS}/c3-running.png`, fullPage: true });

  // 4. The proof and the audit, from the log on disk: the Audit line of the fix, read again until it is there.
  const line = await auditLine(mei, /servers? fixed and checked/, undefined, known);
  await expect(line).toContainText('2 of 2 servers fixed and checked');
  await line.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Done by')).toContainText('AWS Systems Manager, fixed command');
  if (process.env.DF_E2E_AGENT) await expect(proof).toContainText('🤖 ');
  await mei.screenshot({ path: `${SHOTS}/c4-proof.png`, fullPage: true });
});
