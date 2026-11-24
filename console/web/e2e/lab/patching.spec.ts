// Weekly patching on the console (Goal 41, M3 slice 3.1): the checks of the old page's app/e2e/patching.spec.ts.
// The old card put Scan and Approve in one person's hands; on the console Ben (ops) scans (a read-only command) and
// asks to install, and Mei (manager), who did not ask, approves it in Approvals (M5) before anything runs. It installs
// every approved patch, so lab/e2e.sh runs it last, and every approval is a test approval. The numbers the console
// does not draw per server (the restart-pending count) are read from the console's own card answer, and the page's
// own words are checked too. DF_E2E_PATCHING=1 runs it; DF_E2E_LAB=1 comes from lab/e2e.sh. The old card's proof
// panel is the Audit drawer now (docs/FUTURE.md row 56); its running rows and the restart tick box have no console home.
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  field,
  LAB,
  note,
  SERVER,
  server,
  SHOTS,
  signedIn,
  tile,
  tileValue,
} from './kit.ts';

const SERVERS = [server('a'), server('b')];
const RUNNING = 'Work is running. This page follows it to its end.';

interface PatchCard {
  servers: {
    server: string;
    operation?: string;
    missing: number;
    security: number;
    restartPending: number;
  }[];
  patches: number;
}

test.skip(
  !LAB || !process.env.DF_E2E_PATCHING,
  'Set DF_E2E_LAB=1 and DF_E2E_PATCHING=1 to install patches in the lab (lab/e2e.sh does).',
);

/** The card's answer as the console gives it: the same numbers the page draws, and the ones it does not draw yet. */
async function card(page: Page): Promise<PatchCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/patching`);
  if (answer.status() !== 200) throw new Error(`The console's patching answer is ${answer.status()}.`);
  return (await answer.json()) as PatchCard;
}

test('lab: weekly patching. One click scans; a manager approves; install one server at a time; proof, audit and the rhythm', async ({
  browser,
}) => {
  test.setTimeout(75 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Patching page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/patching');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Patching');
  await expect(
    ben.getByText(/AWS Patch Manager, the approved patches of the AWS default list\./).first(),
  ).toBeVisible({
    timeout: 60_000,
  });

  // The rhythm: the stack owns a weekly scan. An install is due now, because there was none. (The old card's
  // patch-schedule data-found and patch-due data-overdue: the console says the same words, and its tile says "Now".)
  const rhythm = ben.getByRole('region', { name: 'Rhythm' });
  await expect(rhythm).toContainText('Scan only, every Monday at 10:00 SGT');
  await expect(rhythm).not.toContainText('No weekly scan in the lab');
  await expect(tile(ben, 'Next install')).toContainText('No install yet');
  await expect(tileValue(ben, 'Next install')).toHaveText('Now');

  // 2. One click scans both servers. Nothing changes on them: a scan only reads.
  await ben.locator('[data-action="patch-scan"]').click();
  await expect(note(ben, 'Scan started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeVisible({ timeout: 60_000 });
  // The scan ends when the card offers the install (the old card's patch-approve).
  await expect(ben.locator('[data-action="patch-install"]')).toBeVisible({ timeout: 12 * 60_000 });
  await expect(ben.getByRole('alert').filter({ hasText: RUNNING })).toBeHidden();
  await ben.screenshot({ path: `${SHOTS}/c-p1-scanned.png`, fullPage: true });

  const scanned = await card(ben);
  const before: Record<string, number> = {};
  const beforePending: Record<string, number> = {};
  for (const s of SERVERS) {
    const row = ben.getByRole('region', { name: 'Servers' }).getByRole('listitem').filter({ hasText: s });
    await expect(row).toContainText('Scanned');
    const seen = scanned.servers.find((x) => x.server === s)!;
    expect(seen.operation).toBe('Scan');
    before[s] = seen.missing;
    beforePending[s] = seen.restartPending;
    expect(before[s]).toBeGreaterThan(0);
    expect(seen.security).toBeGreaterThan(0);
  }
  // The list of missing patches is on the page. (The old card opened it with "Show the N patch"; the console shows it.)
  expect(
    await ben.getByRole('region', { name: 'Missing patches' }).getByRole('listitem').count(),
  ).toBeGreaterThan(0);
  // Goal F (#467), M6: one click asks the AI reader to explain one row of each new kind, a server (a fleet row) and a missing patch
  // (a scanner finding). It writes nothing: lab/e2e.sh counts two new "explained" log lines here and, at step 6t, asks CloudTrail
  // about this window (saved below) for any call that changes something.
  // The CloudTrail reader takes whole seconds (YYYY-MM-DDTHH:MM:SSZ); the end is rounded up so no call is cut off.
  const stamp = (plusMs = 0) => new Date(Date.now() + plusMs).toISOString().replace(/\.\d+Z$/, 'Z');
  const aiStart = stamp();
  for (const [panel, shot] of [
    ['Servers', 'c-p1-ai-server'],
    ['Missing patches', 'c-p1-ai-finding'],
  ] as const) {
    await ben
      .getByRole('region', { name: panel })
      .getByRole('button', { name: /^Explain / })
      .first()
      .click();
    const drawer = ben.getByRole('dialog');
    await drawer.getByRole('button', { name: 'Ask AI' }).click();
    const ai = drawer.getByRole('region', { name: 'Explained by the AI' });
    await expect(ai.locator('[data-part="ai-by"]')).toHaveText('AI', { timeout: 180_000 });
    await expect(ai.locator('[data-part="ai-source"]').first()).toBeVisible();
    await ben.screenshot({ path: `${SHOTS}/${shot}.png`, fullPage: true });
    await ben.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
  writeFileSync(`${SHOTS}/ai-window-patching.txt`, `${aiStart} ${stamp(1000)}\n`);
  // A restart is never taken with the plain ask: it is its own button, and this step sends the plain one.
  await expect(ben.locator('[data-action="patch-install"]')).toContainText('Ask to install');
  await expect(ben.locator('[data-action="patch-install-restart"]')).toHaveCount(1);

  // 3. Ben asks; Mei approves once. Nothing runs before she does.
  await ben.locator('[data-action="patch-install"]').click();
  await expect(note(ben, 'Asked. A manager who did not ask decides, in Approvals.')).toBeVisible({
    timeout: 30_000,
  });
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Install the missing patches');
  await expect(note(mei, 'Approved. The work started; its page follows it.')).toBeVisible({
    timeout: 60_000,
  });
  // The page follows the install to its end (the old card's patch-running and patch-done). An install takes minutes,
  // so the banner is there when the page reads the card; it goes when the work ends. Ben's page was at rest when Mei
  // approved, so it reads the card again: a page follows work from a read that sees it run.
  await ben.goto('/patching');
  const running = ben.getByRole('alert').filter({ hasText: RUNNING });
  await expect(running).toBeVisible({ timeout: 60_000 });
  await ben.screenshot({ path: `${SHOTS}/c-p2-installing.png`, fullPage: true });
  await expect(running).toBeHidden({ timeout: 60 * 60_000 });

  const after = await card(ben);
  const done: Record<string, { missing: number; pending: number }> = {};
  for (const s of SERVERS) {
    const seen = after.servers.find((x) => x.server === s)!;
    expect(seen.operation).toBe('Install');
    expect(seen.missing).toBe(0);
    done[s] = { missing: seen.missing, pending: seen.restartPending };
    const row = ben.getByRole('region', { name: 'Servers' }).getByRole('listitem').filter({ hasText: s });
    await expect(row).toContainText('Installed');
    await expect(row).toContainText('Up to date');
  }
  // lab/e2e.sh's read-back reads this file: the numbers the page showed, for each server.
  writeFileSync(`${SHOTS}/patching-page-after.json`, JSON.stringify(done));
  // Every approved patch is installed; the next install is due in a week; nothing is left to approve.
  await expect(tileValue(ben, 'Servers behind')).toHaveText('0 of 2');
  await expect(tileValue(ben, 'Patches missing')).toHaveText('0');
  await expect(tileValue(ben, 'Next install')).toHaveText(/^In \d+ days?$/);
  await expect(ben.locator('[data-action="patch-install"]')).toHaveCount(0);
  // A no-restart install leaves patches that wait for a restart: the tile counts their servers, as the old proof said it.
  const pending = Object.values(done).filter((d) => d.pending > 0).length;
  await expect(tileValue(ben, 'Restart pending')).toHaveText(String(pending));
  await expect(tile(ben, 'Restart pending')).toContainText(
    pending
      ? 'Patches are installed; they take effect after a restart. A restart needs its own approval (not in this demo).'
      : 'No server waits',
  );
  await ben.screenshot({ path: `${SHOTS}/c-p3-installed.png`, fullPage: true });

  // 4. The proof, on the line of the install (the old card's proof panel: FUTURE row 56): what the install did,
  //    whether a restart was allowed, how many patches the set had, and each server's missing and restart-pending
  //    patches before and after, with its result; and who approved it.
  const line = await auditLine(ben, /Weekly patching: /);
  await expect(line).toContainText(/Installed and read back on 2 servers/);
  await line.getByRole('button').first().click();
  const proof = ben.getByRole('dialog');
  await expect(field(proof, 'Proof')).toContainText('Installed and read back on 2 servers');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await expect(field(proof, 'Approved by')).toContainText('TEST approval by agent');
  // The plain ask was sent: no server was allowed to restart, so a patch that needs one still waits.
  await expect(field(proof, 'Restart')).toHaveText('The servers were not allowed to restart.');
  await expect(field(proof, 'Patches')).toHaveText(
    `${scanned.patches} patch${scanned.patches === 1 ? '' : 'es'} in the approved set`,
  );
  for (const s of SERVERS) {
    await expect(field(proof, `Server ${s}`)).toHaveText(
      `Missing before ${before[s]}, after 0; waiting for a restart before ${beforePending[s]}, after ${done[s].pending}. Result: installed.`,
    );
  }
  if (pending) await expect(field(proof, 'Proof')).toContainText('restart pending');
  await ben.screenshot({ path: `${SHOTS}/c-p4-proof.png`, fullPage: true });
  await ben.keyboard.press('Escape');
  await expect(proof).toBeHidden();

  // 5. After a reload, from the log on disk: the scan line and the install line (the old page's "🔍 Patch scan" and
  //    "🩹 Patches approved"), and the same outcome on the install line.
  const scanLine = await auditLine(ben, /Patch scan on 2 servers/);
  await expect(scanLine).toBeVisible();
  await expect(
    ben
      .getByRole('row')
      .filter({ hasText: /Installed and read back on 2 servers/ })
      .first(),
  ).toBeVisible();

  // 6. The Patching page after the reload: last scan, last install and the next due date are shown.
  await ben.goto('/patching');
  await expect(ben.getByRole('main')).toContainText('every approved patch', { timeout: 60_000 });
  await expect(rhythm).not.toContainText('None yet');
  // The old card's "last proof" button has no console home: the proof is on its Audit line (row 56).
});
