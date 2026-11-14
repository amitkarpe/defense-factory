// The first step of a console lab run (Goal 41, M2): the run's three test people sign in through the fake Cognito,
// and the console shows each one's role. Ops may ask but not decide. Runs only from lab/e2e.sh (DF_E2E_LAB=1).
import { expect, test } from '@playwright/test';
import { LAB, SHOTS, signedIn } from './kit.ts';

test.skip(!LAB, 'Set DF_E2E_LAB=1 to run against the lab (lab/e2e.sh does).');

test('lab: Ben (ops), Mei and Dev (managers) sign in; ops has no Approve', async ({ browser }) => {
  const ben = await signedIn(browser, 'Ben Tan');
  await ben.goto('/approvals');
  await expect(ben.locator('[data-action="approve"]')).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c1-ben.png`, fullPage: true });
  for (const who of ['Mei Lin', 'Dev Kumar'] as const) {
    const manager = await signedIn(browser, who);
    await manager.goto('/approvals');
    await expect(manager.getByRole('heading', { name: 'Approvals' })).toBeVisible();
  }
});
