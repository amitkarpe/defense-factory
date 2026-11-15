// AWS's own record on the Audit page, on the console (Goal 41, M2): the checks of the old page's app/e2e/trail.spec.ts.
// Each line shows its AWS events, with the person as the name of the session: the main fix under the approving
// manager's session (the fixed command, once for each server), and the notice drop that started nothing (reads only).
// The fix is the critical one (rsync), as on the old page: one package on two servers, so two commands. The console's
// record lists the first five changes, so a fix of several packages (the main one: six commands) cannot be counted here.
// Runs only from lab/e2e.sh, near the end, when the actions are old enough for CloudTrail's event history
// (DF_E2E_TRAIL=1). It only reads.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { documentName, labFor, labSession, type LabTable } from '../../../../app/src/core/labname.ts';
import { LAB, SHOTS, signedIn } from './kit.ts';

const lab = labFor(
  JSON.parse(readFileSync(new URL('../../../../lab/labs.json', import.meta.url), 'utf8')) as LabTable,
  process.env,
);
/** The console server: the page port + 8 (lab/labs.json), or DF_CONSOLE_SERVER_PORT. The page port itself serves only the page. */
const SERVER = `http://127.0.0.1:${
  process.env.DF_CONSOLE_SERVER_PORT ?? Number(process.env.DF_CONSOLE_PORT ?? '4400') + 8
}`;
/** The AWS session of a test person: "test-agent-as-Mei-Lin@worker1". */
const sessionOf = (name: string): string => labSession(`test-agent-as-${name.replace(/\s+/g, '-')}`, lab);
/** The fixed update command of this lab's stack. */
const UPDATE = documentName(lab, 'update-packages');
/** The package of the critical fix that this spec reads (lab/e2e.sh step 4c). */
const FIXED = 'rsync';

test.skip(
  !LAB || !process.env.DF_E2E_TRAIL,
  'Set DF_E2E_LAB=1 and DF_E2E_TRAIL=1: lab/e2e.sh does, near the end.',
);
// The old page's "check-only" read one cost-check line when no lab ran. The console's cost check runs with slice 3.3,
// but this port does not read its line yet (docs/FUTURE.md row 44).
test.skip(
  process.env.DF_E2E_TRAIL === 'check-only',
  'check-only: this port does not read the cost-check line yet (FUTURE row 44).',
);

interface Entry {
  id: string;
  kind: string;
  notice?: string;
  proof?: { plan?: { files?: string[] } };
}

/** The lines of one kind, newest first, as the console's own list gives them. */
async function lines(page: Page, query: string): Promise<Entry[]> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?${query}&limit=200`);
  expect(answer.status(), query).toBe(200);
  return ((await answer.json()) as { data: Entry[] }).data;
}

/** The count of one part in a text. */
const countOf = (text: string, part: string): number => text.split(part).length - 1;

/**
 * AWS's record of one line, as the page shows it: the row is picked, and "AWS’s record" is pressed again until the
 * events are there (AWS's history is a few minutes behind). It returns the note's words.
 */
async function recordOf(page: Page, query: string, id: string, found: RegExp): Promise<string> {
  await page.goto(`/audit?${query}`);
  const row = page.locator(`[role="row"][data-row="${id}"]`);
  await expect(row).toBeVisible({ timeout: 60_000 });
  await row.getByRole('checkbox').check();
  const said = page.locator('[data-tone="ok"]', { hasText: found }).last();
  await expect(async () => {
    await page.locator('[data-action="trail"]').click();
    await expect(said).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 3 * 60_000, intervals: [15_000] });
  return said.innerText();
}

test("lab: AWS's own record. Each line shows its AWS events, with the person as the name of the session", async ({
  browser,
}) => {
  test.setTimeout(10 * 60_000);
  const mei = await signedIn(browser, 'Mei Lin');

  // 1. The console is LIVE, and the bridge works as its own role (the old page's /api/health check).
  await mei.goto('/');
  await expect(mei.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(mei.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });

  // 2. The critical fix: the second manager's approval started it, so AWS recorded the commands under that manager's
  //    session, once for each server. The line is the newest approved one that names the package.
  const q = encodeURIComponent(FIXED);
  const mine = (await lines(mei, `kind=approved&q=${q}`)).find((e) => e.notice && e.proof);
  if (!mine) throw new Error(`No approved fix of ${FIXED} is in the log.`);
  const fix = await recordOf(mei, `kind=approved&q=${q}`, mine.id, /AWS recorded \d+ change/);
  expect(fix).toContain(`session ${sessionOf('Dev Kumar')}.`);
  expect(countOf(fix, `SendCommand ${UPDATE} (ssm)`)).toBe(2);
  await mei.screenshot({ path: `${SHOTS}/c-trail-fix.png` });

  // 3. The drop of that notice started nothing: AWS recorded reads only, under the person who dropped it.
  const dropped = (await lines(mei, `kind=drop&q=${q}`)).find((e) => e.id === mine.notice);
  if (!dropped) throw new Error(`The drop line ${mine.notice} is not in the log.`);
  const dropWords = await recordOf(
    mei,
    `kind=drop&q=${q}`,
    dropped.id,
    /AWS recorded 0 changes and [1-9]\d* read-only call/,
  );
  expect(dropWords).toContain(`session ${sessionOf('Ben Tan')}.`);
  await mei.screenshot({ path: `${SHOTS}/c-trail-drop.png` });
});
