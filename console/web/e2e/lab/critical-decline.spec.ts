// Goal O, milestone 5 (#592): the two-person path on real lab servers where the second manager says no. Ben (ops) asks;
// Mei, a manager, gives the first approval; Ben asks to decline it; Dev, a second manager, decides. Nothing runs on a
// server: no command is sent, the first row says "Declined", and the Audit names who decided. lab/e2e.sh runs this
// before the critical path and reads the package versions back from AWS before and after.
import { expect, test } from '@playwright/test';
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
  'Set DF_E2E_LAB=1 and DF_E2E_CRITICAL=1 to run this against the lab (lab/e2e.sh does).',
);

test('lab: a critical fix that the second manager declines changes nothing', async ({ browser }) => {
  test.setTimeout(30 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  let drawer = await readNotice(ben, file);
  // The notice is read again while the scanner is behind.
  for (let i = 0; i < 30; i++) {
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    if (!(await field(found, 'The scanner').count())) break;
    await ben.waitForTimeout(45_000);
    drawer = await readNotice(ben, file);
  }
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  const mei = await signedIn(browser, 'Mei Lin');
  const before = await commandsSent(mei);
  await drawer.getByRole('button', { name: 'Ask to fix 1 group' }).click();
  await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'A critical fix: nothing runs until a second manager approves.')).toBeVisible({
    timeout: 60_000,
  });

  await ben.goto('/approvals');
  const waiting = ben.getByRole('row').filter({ hasText: 'Waits for a second manager' }).first();
  await expect(waiting).toBeVisible({ timeout: 30_000 });
  await waiting.getByRole('checkbox').check();
  await ben.locator('[data-action="decline-critical"]').click();
  await expect(note(ben, 'Asked. A manager decides, in this list. Nothing runs.')).toBeVisible({
    timeout: 30_000,
  });

  const dev = await signedIn(browser, 'Dev Kumar');
  await approveNewest(dev, 'Decline a critical fix');
  const first = dev.getByRole('row').filter({ hasText: 'Fix a notice' }).first();
  await expect(async () => {
    await dev.goto('/approvals');
    await expect(first).toContainText('Declined');
  }).toPass({ timeout: 60_000 });
  await expect(first).not.toContainText('Waits for a second manager');
  // Goal T (#607): the decline's own row says what happened, and not that something started.
  const own = dev.getByRole('row').filter({ hasText: 'Decline a critical fix' }).first();
  await expect(own).toContainText('Decline recorded');
  await expect(own).not.toContainText('Started on the bridge');
  await dev.screenshot({ path: `${SHOTS}/c-d1-declined.png`, fullPage: true });
  expect(await commandsSent(dev)).toBe(before);

  const line = await auditLine(dev, /management approval was not given/);
  await expect(line).toContainText('Nothing ran.');
  await expect(line).toContainText('Dev Kumar');
  await dev.screenshot({ path: `${SHOTS}/c-d2-audit.png`, fullPage: true });

  // Goal O, milestone 2: a critical scan answer, recorded only, starts both clocks and says what they count from.
  const scan = await readNotice(ben, `${SCENARIOS}/critical-scan.oss.txt`);
  await scan.getByRole('button', { name: /^Record it to (fix|answer) it$/ }).click();
  const link = scan.locator('[data-part="open-reply"]');
  await expect(link).toBeVisible({ timeout: 60_000 });
  const href = await link.getAttribute('href');
  const reply = await ben.context().newPage();
  const box = reply.locator('[data-part="reply"]');
  await expect(async () => {
    await reply.goto(href!);
    await expect(box.locator('[data-part="reply-clock-from"]')).toContainText(
      'Counted from the time this scan was recorded here.',
    );
  }).toPass({ timeout: 30_000 });
  await expect(box.locator('[data-part="reply-clock-reply"]')).toHaveAttribute('data-state', 'running');
  await expect(box.locator('[data-part="reply-clock-fix"]')).toHaveAttribute('data-state', 'running');
  await reply.screenshot({ path: `${SHOTS}/c-d3-scan-clock.png`, fullPage: true });
});
