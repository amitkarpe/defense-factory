// Every notice gets an answer, on the console (Goal 41, M2 slice 2.2f): the checks of the old page's
// app/e2e/outcomes.spec.ts. Four sample notices end in the four outcomes: Fix, Hosted (no action), Not ours, Needs a
// person. A confirmation writes one line in the log and sends nothing to any server; on the console it is an ask, so a
// manager who did not ask decides it in Approvals (slice 2.2d). It approves no fix. Run it before the fixes, while the
// servers still have their findings (lab/e2e.sh runs it at step 4o). DF_E2E_NO_SERVERS=1 leaves out the Fix notice and
// the Not-ours notice, for a check with no lab servers. DF_E2E_OUTCOMES=1 runs it; DF_E2E_LAB=1 comes from lab/e2e.sh.
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { commandsSent, field, LAB, linesOf, note, readNotice, SCENARIOS, SHOTS, signedIn } from './kit.ts';

const text = (name: string): string => readFileSync(`${SCENARIOS}/${name}`, 'utf8');
const servers = !process.env.DF_E2E_NO_SERVERS;

test.skip(
  !LAB || !process.env.DF_E2E_OUTCOMES,
  'Set DF_E2E_LAB=1 and DF_E2E_OUTCOMES=1 to run against the lab.',
);

/** The answer of the open drawer. */
const answerOf = (drawer: Locator): Locator => drawer.getByRole('region', { name: 'What the reader found' });

/** Reads the next notice in the open drawer: a text that a person pastes. A refusal ends the test with its words. */
async function readText(page: Page, body: string): Promise<Locator> {
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('The notice').fill(body);
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = answerOf(drawer);
  const refused = drawer.getByRole('alert');
  await expect(found.or(refused).first()).toBeVisible({ timeout: 180_000 });
  if (await refused.count()) throw new Error(`The notice was not read: ${await refused.first().innerText()}`);
  return drawer;
}

/** Records the notice that the drawer read: a confirmation names the record of its notice. */
async function record(page: Page, drawer: Locator, what = 'Record it to fix it'): Promise<void> {
  await drawer.getByRole('button', { name: what }).click();
  await expect(note(page, 'Recorded.')).toBeVisible({ timeout: 60_000 });
}

test('lab: four notices end in the four outcomes; a confirm writes one line and sends nothing to a server', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');
  // 1. The console is LIVE and the bridge answers as its own role. The old page printed "2 lab servers online"; the
  //    console has no server list, and the Fix notice's read below counts the servers that the match saw (2).
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });
  // The lines that a confirmation writes, before any is asked (the old page counted them on its Audit tab).
  const before = { hosted: await linesOf(ben, 'hosted'), notOurs: await linesOf(ben, 'not-ours') };

  if (servers) {
    // 2. Fix: a vendor mail about Linux packages. The scanner finds them on both servers.
    const fixDrawer = await readNotice(ben, `${SCENARIOS}/vendor-notice.txt`);
    const fix = answerOf(fixDrawer);
    await expect(field(fix, 'State')).toHaveText('Fixes found');
    await expect(field(fix, 'Servers that need a fix')).toHaveText('2');
    await expect(field(fix, '🩹 Fix')).toHaveText('3');
    await expect(field(fix, '☁️ Hosted, no action')).toHaveText('0');
    await expect(field(fix, '🙋 Needs a person')).toHaveText('0');
    // Its log4j row: no server has it, and the register does not list it, so it is not ours and needs an answer.
    await expect(fix.getByRole('region', { name: '🚫 Not ours' })).toContainText('CVE-2021-44228');
    // Nothing runs before a person records it and a manager approves; this step presses neither.
    await expect(fixDrawer.getByRole('button', { name: 'Record it to fix it' })).toBeVisible();
    await ben.screenshot({ path: `${SHOTS}/c-o1-fix.png`, fullPage: true });

    // 3. Not ours: network devices and Windows. Not in the register, not on any server. Read in the same drawer.
    const notOursDrawer = await readText(ben, text('other-products-notice.txt'));
    const notOurs = answerOf(notOursDrawer);
    await expect(field(notOurs, 'State')).toHaveText('Nothing to fix');
    await expect(field(notOurs, '🩹 Fix')).toHaveText('0');
    await expect(field(notOurs, '☁️ Hosted, no action')).toHaveText('0');
    await expect(field(notOurs, '🙋 Needs a person')).toHaveText('0');
    for (const cve of ['CVE-2023-20198', 'CVE-2023-4966', 'CVE-2024-38063'])
      await expect(notOurs.getByRole('region', { name: '🚫 Not ours' })).toContainText(cve);
    await record(ben, notOursDrawer, 'Record it to answer it');
    // There is no fix to ask for: the notice's only answers are "not ours".
    await expect(notOursDrawer.getByRole('button', { name: /^Ask to fix/ })).toHaveCount(0);
    let sent = await commandsSent(ben);
    await notOursDrawer.getByRole('button', { name: 'Confirm: not ours' }).click();
    await expect(note(ben, 'Asked. A manager decides.')).toBeVisible({ timeout: 30_000 });
    expect(await commandsSent(ben)).toBe(sent); // the ask sent no command
    await ben.screenshot({ path: `${SHOTS}/c-o2-not-ours.png`, fullPage: true });

    // 4. Hosted, no action: the register says the vendor runs and patches Confluence. A new read starts a new record.
    const hostedDrawer = await readText(ben, text('hosted-product-notice.txt'));
    const hostedAnswer = answerOf(hostedDrawer);
    await expect(field(hostedAnswer, 'State')).toHaveText('Nothing to fix');
    await expect(field(hostedAnswer, '🩹 Fix')).toHaveText('0');
    await expect(field(hostedAnswer, '☁️ Hosted, no action')).toHaveText('1');
    await expect(field(hostedAnswer, '🚫 Not ours')).toHaveText('0');
    await expect(field(hostedAnswer, '🙋 Needs a person')).toHaveText('0');
    const hosted = hostedAnswer.getByRole('region', { name: '☁️ Hosted, no action' });
    await expect(hosted).toContainText('Confluence');
    await expect(hosted).toContainText('CVE-2023-22515');
    // A notice that is hosted only has no fix to ask for; it is recorded to be answered.
    await expect(hostedDrawer.getByRole('button', { name: 'Record it to answer it' })).toBeVisible();
    await record(ben, hostedDrawer, 'Record it to answer it');
    await expect(hostedDrawer.getByRole('button', { name: /^Ask to fix/ })).toHaveCount(0);
    sent = await commandsSent(ben);
    await hostedDrawer.getByRole('button', { name: 'Confirm: no action' }).click();
    await expect(note(ben, 'Asked. A manager decides.')).toBeVisible({ timeout: 30_000 });
    expect(await commandsSent(ben)).toBe(sent); // the ask sent no command
    await ben.screenshot({ path: `${SHOTS}/c-o3-hosted.png`, fullPage: true });
  }

  // 5. Needs a person: we run GitLab ourselves, and there is no fixed command for it. Nothing to confirm, nothing to
  //    approve and nothing to record.
  const peopleDrawer = await readText(ben, text('self-managed-notice.txt'));
  const people = answerOf(peopleDrawer);
  await expect(field(people, 'State')).toHaveText('A person reads it');
  await expect(field(people, '🩹 Fix')).toHaveText('0');
  await expect(field(people, '☁️ Hosted, no action')).toHaveText('0');
  await expect(field(people, 'A person checks 1')).toContainText('GitLab');
  await expect(field(people, 'A person checks 1')).toContainText('Owner: Platform team');
  await expect(peopleDrawer.getByRole('button', { name: /^Record|^Ask to fix|^Confirm:/ })).toHaveCount(0);
  await ben.screenshot({ path: `${SHOTS}/c-o4-needs-person.png`, fullPage: true });

  // 5b. A library inside our own tool: the register lists it as a part of ops-report.
  await readText(ben, text('own-tool-notice.txt'));
  await expect(field(people, 'State')).toHaveText('A person reads it');
  await expect(field(people, '🙋 Needs a person')).toHaveText('1');
  await expect(field(people, 'A person checks 1')).toContainText('ops-report');
  await expect(field(people, 'A person checks 1')).toContainText('Owner: Development team');
  await expect(peopleDrawer.getByRole('button', { name: /^Record|^Ask to fix|^Confirm:/ })).toHaveCount(0);

  // 6. Mei, a manager who did not ask, decides the two confirmations: the newest request first (not ours, then
  //    hosted). Nothing is sent to a server; each decision writes one line in the log.
  if (servers) {
    const sent = await commandsSent(mei);
    for (let i = 0; i < 2; i++) {
      // A decided request stays in the list (its state changes), so take the newest one that still waits. Row 0 was
      // taken twice before: the hosted confirm, decided already, and the not-ours request stayed asked.
      await mei.goto('/approvals');
      const first = mei
        .getByRole('row')
        .filter({ hasText: 'Confirm: no action needed' })
        .filter({ hasText: 'Waits for a second person' })
        .first();
      await expect(first).toBeVisible({ timeout: 30_000 });
      await first.getByRole('checkbox').check();
      await mei.locator('[data-action="approve"]').click();
      await expect(note(mei, 'Approved. Done.')).toBeVisible({ timeout: 60_000 });
    }
    expect(await commandsSent(mei)).toBe(sent); // a confirmation sent no command
    await expect.poll(() => linesOf(mei, 'hosted'), { timeout: 60_000 }).toBe(before.hosted + 1);
    await expect.poll(() => linesOf(mei, 'not-ours'), { timeout: 60_000 }).toBe(before.notOurs + 1);

    // 7. The log has one line for each: the two confirmations, and the outcome on the line of each drop.
    await ben.goto('/audit?kind=hosted');
    await expect(
      ben.getByText('Confirmed: hosted, no action. Nothing was sent to any server.').first(),
    ).toBeVisible();
    await ben.goto('/audit?kind=not-ours');
    await expect(ben.getByText('Confirmed: not ours. Nothing was sent to any server.').first()).toBeVisible();
    await ben.goto('/audit?kind=drop');
    // A read is read-only on the console (FUTURE row 48): only a recorded notice writes a drop line (the two that
    // step 3 and step 4 recorded). The Fix notice and the two Needs-a-person notices were read, not recorded.
    await expect(ben.getByText(/3 items read, 0 servers affected\. Not ours: 3/).first()).toBeVisible();
    await expect(ben.getByText(/0 servers affected\. Hosted, no action: 1/).first()).toBeVisible();
    await expect(ben.getByText(/Needs a person: 1/)).toHaveCount(0);
    await expect(ben.getByText(/2 servers affected\. Fix: 3/)).toHaveCount(0);
    await ben.screenshot({ path: `${SHOTS}/c-o5-audit.png`, fullPage: true });
  }
});
