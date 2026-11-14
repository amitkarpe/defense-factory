// The scanner's agreement on the console (Goal 41, M2 slice 2.3b): the checks of the old page's
// app/e2e/scanner.spec.ts. After a real fix, the second check (Trivy in this free lab account, Amazon Inspector where it
// exists) agrees, and the proof shows the measured time. It runs after the main fix (lab/e2e.sh runs it at step 6),
// against the same lab servers, and it reads only. DF_E2E_SCANNER=1 runs it; DF_E2E_SCANNER_MINUTES is how long to wait
// (default 45). DF_E2E_LAB=1 comes from lab/e2e.sh.
import { expect, test } from '@playwright/test';
import { auditLine, field, LAB, SHOTS, signedIn } from './kit.ts';

const minutes = Number(process.env.DF_E2E_SCANNER_MINUTES ?? 45);

test.skip(
  !LAB || !process.env.DF_E2E_SCANNER,
  'Set DF_E2E_LAB=1 and DF_E2E_SCANNER=1 to wait for the scanner (lab/e2e.sh does).',
);

test('lab: the scanner agrees, with the measured time on the proof', async ({ browser }) => {
  test.setTimeout((minutes + 2) * 60_000);
  const mei = await signedIn(browser, 'Mei Lin');
  // The newest approved fix, as the old page's "Open proof" on the first Audit line: its proof is the Audit drawer.
  const line = await auditLine(mei, /servers? fixed and checked/);
  await line.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  // The second check is on the proof while it waits, as the old page's scanner line was.
  const second = field(proof, 'Second check');
  await expect(second).toBeVisible();
  await expect(second).not.toHaveText('');
  await mei.screenshot({ path: `${SHOTS}/c7a-scanner-waiting-or-done.png`, fullPage: true });
  // The open drawer follows the log: the console server follows it every five seconds and the list asks again every five
  // seconds, so the agreement shows here with no reload and no second click (the old page read the log again every 15).
  await expect(second).toContainText(/The scanner agrees, (\d+ seconds|about \d+ minutes) after the fix\./, {
    timeout: minutes * 60_000,
  });
  await mei.screenshot({ path: `${SHOTS}/c7-scanner-agrees.png`, fullPage: true });
});
