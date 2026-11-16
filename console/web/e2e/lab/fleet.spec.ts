// A bigger fleet on the console (Goal 41, M3 slice 3.5): the checks of the old page's app/e2e/fleet.spec.ts.
// Six lab servers a to f (lab/lab.sh servers 6). Ben (ops) asks for the batch size and the restart window; Mei
// (manager), who did not ask, approves each in Requests (M5). A gawk fix (no restart) then runs in batches; a kernel
// fix (it restarts every server) is refused outside the window and starts with a manager's own reason. Runs only when
// asked: DF_E2E_FLEET=on, with the bridge started with DF_APPROVER=test-agent (lab/e2e.sh does). The Fleet page says
// the old card's example plan and its "Closed now" line (row 63); the fix's per-batch list is in its Audit line's
// drawer. The old proof page's PDF has no console home (row 51).
import { expect, test, type Page } from '@playwright/test';
import { batchPlanText } from '../../../../app/src/core/batches.ts';
import { hh, windowOpen } from '../../../../app/src/core/fleet.ts';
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

const on = process.env.DF_E2E_FLEET === 'on';
const [A, B, C, D, E, F] = (['a', 'b', 'c', 'd', 'e', 'f'] as const).map(server);
const REASON = 'Live proof of the restart window (Goal 33)';
const ASKED = 'Asked. A manager who did not ask decides, in Requests.';
const DECIDED = 'Approved. It is done; the log has the line.';

/** One Fleet setting, as the Fleet page's own route gives it. */
interface FleetRow {
  id: 'batch' | 'window';
  setting: string;
  value: string;
  who: string;
  at: string;
}
/** One line of the log, as the Audit page's own route gives it. */
interface Line {
  id: string;
  kind: string;
  what: string;
  outcome: string;
  proof?: {
    results?: { server: string; status: string }[];
    batches?: { servers: string[]; state: string; note?: string; sick?: string[] }[];
  };
}

test.skip(
  !LAB || !on,
  'Set DF_E2E_LAB=1 and DF_E2E_FLEET=on to run the six-server fleet step (lab/e2e.sh does).',
);

/** The two settings, as the console's Fleet page reads them. */
async function fleet(page: Page): Promise<FleetRow[]> {
  const answer = await page.request.get(`${SERVER}/v1/automation/fleet`);
  if (answer.status() !== 200) throw new Error(`The console's fleet answer is ${answer.status()}.`);
  return ((await answer.json()) as { data: FleetRow[] }).data;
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
  await expect(page.getByText(DECIDED)).toBeVisible({ timeout: 60_000 });
}

/** Ben asks for a fleet setting; Mei, who did not ask, approves it. */
async function setSize(ben: Page, mei: Page, size: number): Promise<void> {
  await ben.goto('/fleet');
  await ben.getByRole('button', { name: 'Ask to change' }).click();
  await ben.getByLabel('Batch size (1 to 4 servers)').fill(String(size));
  await ben.getByRole('button', { name: 'Ask for this batch size' }).click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await decide(mei, 'Fleet: batch size');
}

/** Ben asks for the restart window (or for none); Mei approves it. */
async function setWindow(ben: Page, mei: Page, start?: number, end?: number): Promise<void> {
  await ben.goto('/fleet');
  await ben.getByRole('button', { name: 'Ask to change' }).click();
  if (start === undefined || end === undefined) {
    await ben.getByRole('button', { name: 'Ask for no window' }).click();
  } else {
    await ben.getByLabel('Restart window starts (hour, Singapore time)').fill(String(start));
    await ben.getByLabel('Restart window ends (hour, Singapore time)').fill(String(end));
    await ben.getByRole('button', { name: 'Ask for this window' }).click();
  }
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await decide(mei, 'Fleet: restart window');
}

test('lab: six servers, batch size 4, restart window. A gawk fix in batches; a kernel fix refused outside the window, started with a reason', async ({
  browser,
}) => {
  test.setTimeout(120 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');

  // 1. Batch size 4, and a window that does not include now (Singapore time, UTC+8): it starts 2 hours ahead and
  //    lasts 2 hours. The old card's fleet-size-4 and fleet-window-set were one manager's clicks; the console asks
  //    and a manager who did not ask decides.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await setSize(ben, mei, 4);
  const hour = new Date(Date.now() + 8 * 3_600_000).getUTCHours();
  const start = (hour + 2) % 24;
  const end = (hour + 4) % 24;
  await setWindow(ben, mei, start, end);
  await ben.goto('/fleet');
  const sizeRow = ben.getByRole('row').filter({ hasText: 'Batch size' }).first();
  const windowRow = ben.getByRole('row').filter({ hasText: 'Restart window' }).first();
  const planLine = ben
    .locator('dt', { hasText: /^Example plan of 8 servers$/ })
    .locator('xpath=following-sibling::dd[1]');
  const stateLine = ben
    .locator('dt', { hasText: /^Restart window$/ })
    .locator('xpath=following-sibling::dd[1]');
  await expect(sizeRow).toContainText(`${4} servers at a time`, { timeout: 60_000 });
  await expect(windowRow).toContainText(`${hh(start)} to ${hh(end)} Singapore time`);
  // Read the settings only now: the rows above wait until the decisions are applied (a read right after goto gave the old 2).
  const settings = await fleet(ben);
  expect(settings.find((f) => f.id === 'batch')?.value).toBe('4 servers at a time');
  expect(settings.find((f) => f.id === 'window')?.value).toBe(`${hh(start)} to ${hh(end)} Singapore time`);
  // Row 63: the old card's example plan for the sample's eight servers, and its window state, on the page itself.
  await expect(planLine).toContainText(batchPlanText(8, 4));
  await expect(stateLine).toContainText(
    windowOpen({ start, end }, new Date())
      ? 'Open now: a fix that restarts a server may start.'
      : `Closed now: a fix that restarts a server waits until ${hh(start)}.`,
  );
  await ben.screenshot({ path: `${SHOTS}/c-f1-settings.png`, fullPage: true });

  // 2. A fix with no restart is not held by the window: six servers in three batches of 1, 4 and 1. (The old card's
  //    "6 servers need a fix", then one Approve.)
  const knownGawk = await auditIds(mei, /6 of 6 servers fixed and checked/);
  const gawk = await readNotice(ben, `${SCENARIOS}/fleet-batches-notice.csv`);
  const found = gawk.getByRole('region', { name: 'What the reader found' });
  await expect(field(found, 'Servers that need a fix')).toHaveText('6');
  await askToFix(ben);
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const gawkLine = await auditLine(mei, /6 of 6 servers fixed and checked/, 45 * 60_000, knownGawk);
  await expect(gawkLine).toContainText('6 of 6 servers fixed and checked');
  const gawkId = await gawkLine.getAttribute('data-row');
  if (!gawkId) throw new Error('The gawk fix line has no log id.');
  const gawkProof = await line(mei, gawkId);
  const gawkBatches = gawkProof.proof?.batches ?? [];
  expect(gawkBatches).toHaveLength(3);
  expect(gawkBatches[0]?.servers).toEqual([A]);
  expect(gawkBatches[1]?.servers).toEqual([B, C, D, E]);
  expect(gawkBatches[2]?.servers).toEqual([F]);
  for (const batch of gawkBatches) expect(batch.state).toBe('healthy');
  await gawkLine.getByRole('button').first().click();
  const gawkField = mei.getByRole('dialog');
  await expect(field(gawkField, 'Proof')).toHaveText('6 of 6 servers fixed and checked again.');
  await expect(field(gawkField, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  // The per-batch list (row 63), in the old proof page's words: each batch in order, with each of its servers and
  // "Fixed, healthy" (the old page's `proof-batch` rows), and a health check after each one. The old check joined the
  // servers that were fixed the same way into one line: "b, c, d, e: ✅ Fixed, healthy.".
  await expect(field(gawkField, 'Batch 1')).toHaveText(`${A}: ✅ Fixed, healthy.`);
  await expect(field(gawkField, 'Batch 2')).toHaveText(`${B}, ${C}, ${D}, ${E}: ✅ Fixed, healthy.`);
  await expect(field(gawkField, 'Batch 3')).toHaveText(`${F}: ✅ Fixed, healthy.`);
  await expect(field(gawkField, 'Health check')).toHaveText('After each batch.');
  await mei.screenshot({ path: `${SHOTS}/c-f2-gawk.png`, fullPage: true });
  await mei.keyboard.press('Escape');

  // 3. The kernel fix restarts servers: the window is closed, so it is refused. A refused fix is final on the console
  //    ("Did not start": docs/foundation/M1.md 4.3, commands.test.ts); the old card's "start now" on the same request
  //    has no console home (docs/FUTURE.md row 66). So Ben asks again, and Mei approves that new request outside the
  //    window. Without a reason the button stays off; the reason is the approving manager's own.
  const askKernel = async (): Promise<void> => {
    const kernel = await readNotice(ben, `${SCENARIOS}/loop-restart-notice.csv`);
    await kernel.getByRole('button', { name: 'Record it to fix it' }).click();
    await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
    for (const box of await kernel.getByRole('checkbox').all()) await box.uncheck();
    await kernel.getByRole('checkbox', { name: /^kernel → / }).check();
    await kernel.getByRole('button', { name: 'Ask to fix 1 group' }).click();
    await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  };
  await askKernel();

  const knownKernel = await auditIds(mei, /servers fixed and checked/);
  await approveNewest(mei, 'Fix a notice');
  await expect(note(mei, 'the restart window is closed')).toBeVisible({ timeout: 60_000 });
  await mei.goto('/approvals');
  await expect(mei.locator('[role="row"][data-index="0"]')).toContainText('Did not start', {
    timeout: 30_000,
  });

  // Ben asks again; the newest request is the new one (not "Did not start"), and Mei approves it outside the window.
  await askKernel();
  await mei.goto('/approvals');
  const newest = mei.locator('[role="row"][data-index="0"]');
  await expect(newest).toContainText('Fix a notice', { timeout: 30_000 });
  await expect(newest).not.toContainText('Did not start', { timeout: 30_000 });
  await newest.getByRole('checkbox').check();
  // The old "window-start-now" disabled without a reason: the console's ask for a reason cannot be sent empty.
  await mei.locator('[data-action="approve-outside"]').click();
  const reasonDrawer = mei.getByRole('dialog');
  const reasonButton = reasonDrawer.getByRole('button', { name: 'Approve outside the window' });
  await expect(reasonButton).toBeDisabled();
  await mei.screenshot({ path: `${SHOTS}/c-f3-window-closed.png`, fullPage: true });

  // 4. A manager's reason starts it. The servers that need the kernel restart in batches, each with a health check.
  await reasonDrawer.getByLabel('Your reason to restart outside the maintenance window').fill(REASON);
  await expect(reasonButton).toBeEnabled();
  await reasonButton.click();
  await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  const need = Number(process.env.DF_E2E_FLEET_KERNEL_SERVERS ?? 6);
  const batches = 1 + Math.ceil((need - 1) / 4);
  const kernelLine = await auditLine(mei, /servers fixed and checked/, 65 * 60_000, knownKernel);
  await expect(kernelLine).toContainText(`${need} of ${need} servers fixed and checked`);
  const kernelId = await kernelLine.getAttribute('data-row');
  if (!kernelId) throw new Error('The kernel fix line has no log id.');
  const kernelProof = await line(mei, kernelId);
  const kernelBatches = kernelProof.proof?.batches ?? [];
  expect(kernelBatches).toHaveLength(batches);
  for (const batch of kernelBatches) expect(batch.state).toBe('healthy');
  await kernelLine.getByRole('button').first().click();
  const kernelField = mei.getByRole('dialog');
  await expect(field(kernelField, 'Proof')).toHaveText(`${need} of ${need} servers fixed and checked again.`);
  // The per-batch list (row 63): one field for each batch, in order, each "Fixed, healthy" (the old page's
  // `proof-batch` rows), and a health check after each one.
  for (let b = 1; b <= batches; b += 1) {
    await expect(field(kernelField, `Batch ${b}`)).toContainText('✅ Fixed, healthy.');
  }
  await expect(field(kernelField, 'Health check')).toHaveText('After each batch.');
  await mei.screenshot({ path: `${SHOTS}/c-f4-kernel.png`, fullPage: true });
  await mei.keyboard.press('Escape');

  // 5. The log keeps the override with its reason. The settings go back to the defaults (the old card's
  //    fleet-window-clear and fleet-size-2; on the console each is an ask and a decision).
  const override = await auditLine(mei, /Restart outside the window/, 5 * 60_000);
  await expect(override).toContainText(REASON);
  await mei.goto('/audit');
  await expect(mei.getByRole('row').filter({ hasText: /Restart outside the window/ })).toHaveCount(1, {
    timeout: 30_000,
  });
  await setWindow(ben, mei);
  await setSize(ben, mei, 2);
  await ben.goto('/fleet');
  await expect(sizeRow).toContainText('2 servers at a time', { timeout: 60_000 });
  await expect(windowRow).toContainText('no window: a restart may start at any time');
  // Row 63: the plan follows the saved size, and with no window a restart may start at any time.
  await expect(planLine).toContainText(batchPlanText(8, 2));
  await expect(stateLine).toHaveText('No window: a restart may start at any time.');
  await ben.screenshot({ path: `${SHOTS}/c-f5-defaults.png`, fullPage: true });
});
