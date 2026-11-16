// Cost and tidy-up on the console (Goal 41, M3 slice 3.3): the checks of the old page's app/e2e/costs.spec.ts.
// Ben (ops) runs the cost check (it only reads AWS) and asks to delete this project's two planted leftovers; Mei
// (manager), who did not ask, approves it in Approvals (M5). The bridge deletes them one at a time, reads AWS back,
// and the pair's proof is on the tidy-up's Audit line. lab/e2e.sh plants the leftovers (lab/lab.sh leftovers plant)
// and reads AWS back after this spec: one disk that no server uses, and one snapshot that no image uses. DF_E2E_COSTS=1
// runs it; DF_E2E_LAB=1 comes from lab/e2e.sh. The console draws the proof's rows, its saved field and its outcome in
// the tidy-up line's drawer (docs/FUTURE.md row 59); this spec reads them from the drawer and the line's own answer, so
// every check is kept.
import { expect, test, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  field,
  LAB,
  note,
  SERVER,
  SHOTS,
  signedIn,
  STACK,
  tile,
  tileValue,
} from './kit.ts';

const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const STARTED = 'Approved. The work started; its page follows it.';

interface Waste {
  kind: string;
  name: string;
  monthly: number;
}
/** The card's own answer: the same numbers the page draws. */
interface CostsCard {
  checked: boolean;
  due: { at: string; overdue: boolean };
  at?: string;
  summary?: string;
  total?: number;
  mine?: Waste[];
  mineTotal?: number;
  others?: Waste[];
  othersTotal?: number;
  gaps?: { kind: string; missing: number; of: number }[];
  fresh?: boolean;
  job?: { id: string };
}
/** One leftover of the tidy-up's proof. */
interface TidyResult {
  kind: string;
  name: string;
  monthly: number;
  status: string;
  note: string;
}
interface TidyProof {
  results: TidyResult[];
  /** Read back from AWS after the deletes: how many of the approved leftovers are still there. */
  left: number;
  approver: string;
  approval: string;
}
/** One line of the log, as the Audit page's own route gives it (the proof is drawn in the drawer: row 59). */
interface Entry {
  id: string;
  kind: string;
  what: string;
  outcome: string;
  tidy?: TidyProof;
}

test.skip(
  !LAB || !process.env.DF_E2E_COSTS,
  'Set DF_E2E_LAB=1 and DF_E2E_COSTS=1 to tidy the lab leftovers (lab/e2e.sh does).',
);

/** The card's answer as the console gives it. */
async function card(page: Page): Promise<CostsCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/costs`);
  if (answer.status() !== 200) throw new Error(`The console's costs answer is ${answer.status()}.`);
  return (await answer.json()) as CostsCard;
}

/** The lines of the log that match one query, newest first, as the Audit page's own list gives them. */
async function entries(page: Page, query: string): Promise<Entry[]> {
  const answer = await page.request.get(`${SERVER}/v1/audit/entries?${query}&limit=200`);
  if (answer.status() !== 200) throw new Error(`The log's lines: ${answer.status()}.`);
  return ((await answer.json()) as { data: Entry[] }).data;
}

test('lab: cost and tidy-up. The page shows what costs money for nothing; one approval deletes our own leftovers; AWS read back; proof and audit', async ({
  browser,
}) => {
  test.setTimeout(15 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Costs page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/costs');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Costs');
  // No cost check yet (the old card's cost-summary), so one is due now (its cost-due data-overdue), and there is
  // nothing to delete (its cost-approve count of 0).
  await expect(ben.getByRole('main')).toContainText('No cost check yet.', { timeout: 60_000 });
  const fresh = await card(ben);
  expect(fresh.checked).toBe(false);
  expect(fresh.due.overdue).toBe(true);
  await expect(tileValue(ben, 'Next check')).toHaveText('Now');
  await expect(tile(ben, 'Next check')).toContainText('No check yet');
  await expect(ben.locator('[data-action="cost-tidy"]')).toHaveCount(0);

  // 2. One click reads the lab account. It changes nothing. (The old card's cost-summary data-mine "2".)
  await ben.locator('[data-action="cost-check"]').click();
  await expect(note(ben, 'Checked. The page shows the new answer.')).toBeVisible({ timeout: 90_000 });
  await expect(async () => {
    expect((await card(ben)).mine).toHaveLength(2);
  }).toPass({ timeout: 60_000, intervals: [5_000] });
  const read = await card(ben);
  expect(read.summary).toContain('2 leftovers of this project can be deleted here: USD 0.15 a month.');
  expect(read.mineTotal).toBe(0.15); // 1 GiB disk at 0.096 (shown as 0.10) and 1 GiB snapshot at 0.05
  const mine = read.mine ?? [];
  expect(mine.find((w) => w.kind === 'disk')?.name).toBe(`${STACK}-leftover-disk`);
  expect(mine.find((w) => w.kind === 'snapshot')?.name).toBe(`${STACK}-leftover-snapshot`);
  const leftovers = ben.getByRole('region', { name: "This project's leftovers" });
  await expect(leftovers.getByRole('listitem')).toHaveCount(2);
  await expect(leftovers).toContainText(`${STACK}-leftover-disk`);
  await expect(leftovers).toContainText(`${STACK}-leftover-snapshot`);
  await expect(tileValue(ben, "This project's leftovers")).toHaveText('USD 0.15');
  await expect(tile(ben, "This project's leftovers")).toContainText('2 leftovers can be deleted here');
  // Other work: a list, in dollars, with no button. What other work the account holds is not ours to plant (the old page's
  // run found a stopped server there; the account has none now, G41 M3 run 10), so these checks run on whatever the check
  // read, and are skipped when it read none.
  const others = ben.getByRole('region', { name: 'Other work: a list for the owner' });
  if (read.others?.length) {
    await expect(others.getByRole('listitem').first()).toBeVisible();
    await expect(others.getByRole('button')).toHaveCount(0);
    await expect(others.getByRole('checkbox')).toHaveCount(0);
    if (read.others.some((w) => w.kind === 'stopped-server'))
      await expect(
        others
          .getByRole('listitem')
          .filter({ hasText: 'A stopped server that still pays for its disks' })
          .first(),
      ).toBeVisible();
  }
  // The gaps: the resources with no owner or project tag, by kind (the old card's cost-gaps named snapshots).
  if (read.gaps?.some((g) => g.kind === 'snapshots'))
    await expect(ben.getByRole('region', { name: 'Tags' })).toContainText('Snapshots');
  // The check is fresh, so the next one is due in a week (the old card's cost-due data-overdue "false").
  expect(read.due.overdue).toBe(false);
  await expect(tileValue(ben, 'Next check')).toHaveText(/^In \d+ days?$/);
  await ben.screenshot({ path: `${SHOTS}/c-c1-checked.png`, fullPage: true });

  // 3. Ask, then one approval by a manager who did not ask: this project's two leftovers are deleted, one at a time.
  //    Then AWS is read back. (The old card's cost-approve: "Approve: delete 2 leftovers, save USD 0.15 a month".)
  await expect(ben.locator('[data-action="cost-tidy"]')).toHaveText(
    'Ask to delete 2 leftovers, save USD 0.15 a month',
  );
  await ben.locator('[data-action="cost-tidy"]').click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Delete leftovers');
  await expect(note(mei, STARTED)).toBeVisible({ timeout: 60_000 });
  // A delete ends in seconds, so the page may never show the banner: the tidy-up's own line is the wait, and its
  // outcome carries the read-back (the old card's cost-done: data-ok "true", and those words).
  const line = await auditLine(mei, /Tidy-up: delete 2 leftovers of this project/, 10 * 60_000);
  await expect(line).toContainText(
    '2 leftovers deleted. AWS read back: all of them are gone. Saves up to USD 0.15 a month.',
  );

  // 4. The proof, from the line's own answer (the old card's panel: each row deleted, the money saved, who approved):
  //    one result for each leftover, all deleted, nothing left in AWS, and a test approval, never a human one.
  const id = await line.getAttribute('data-row');
  const entry = (await entries(mei, 'kind=tidied')).find((e) => e.id === id);
  if (!entry?.tidy) throw new Error('The tidy-up line has no proof yet.');
  const tidy = entry.tidy;
  expect(tidy.results).toHaveLength(2); // the old proof's cost-proof-row count
  for (const row of tidy.results) expect(row.status).toBe('deleted');
  expect(tidy.left).toBe(0);
  expect(tidy.results.reduce((n, r) => n + r.monthly, 0).toFixed(2)).toBe('0.15'); // the old proof's data-saved
  expect(tidy.approval).toBe('TEST');
  expect(tidy.approver).toContain('Mei Lin');
  // The same proof where the console shows it today: the tidy-up's Audit line and its detail drawer.
  await line.getByRole('button').first().click();
  const proof = mei.getByRole('dialog');
  await expect(proof).toContainText('2 leftovers deleted. AWS read back: all of them are gone.');
  await expect(proof).toContainText('Not a human approval');
  await expect(field(proof, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  // The proof's rows and its saved field, in the drawer (docs/FUTURE.md row 59): one row for each leftover, all
  // deleted, what the read-back still holds, and the money saved each month.
  await expect(proof.locator('dt', { hasText: /^Leftover \d+$/ })).toHaveCount(2);
  await expect(field(proof, 'Leftover 1')).toHaveText(`disk ${STACK}-leftover-disk: deleted.`);
  await expect(field(proof, 'Leftover 2')).toHaveText(`snapshot ${STACK}-leftover-snapshot: deleted.`);
  await expect(field(proof, 'Read back')).toHaveText('Still there after the read-back: 0');
  await expect(field(proof, 'Saves')).toHaveText('Saves up to USD 0.15 a month');
  await mei.screenshot({ path: `${SHOTS}/c-c3-proof.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(proof).toBeHidden();

  // 5. After it: this project's leftovers are gone (the old card's cost-mine-clean and its data-mine "0"), there is
  //    nothing left to approve, and other work is still there.
  await expect(async () => {
    await ben.goto('/costs');
    expect((await card(ben)).mine).toHaveLength(0);
  }).toPass({ timeout: 10 * 60_000, intervals: [15_000] });
  await expect(tileValue(ben, "This project's leftovers")).toHaveText('USD 0.00');
  await expect(leftovers.getByRole('listitem')).toHaveCount(0);
  await expect(leftovers).toContainText('None. This project left nothing behind.');
  await expect(ben.locator('[data-action="cost-tidy"]')).toHaveCount(0);
  if (read.others?.length) await expect(others.getByRole('listitem').first()).toBeVisible(); // other work is still there
  await ben.screenshot({ path: `${SHOTS}/c-c2-tidied.png`, fullPage: true });

  // 6. After a reload, from the log on disk: the check line and the tidy-up line (the old page's "💰 Cost check"
  //    and "🧹 Tidy-up approved"), and the same proof from the line.
  await ben.goto('/audit');
  await expect(
    ben.getByRole('row').filter({ hasText: 'Cost check of the lab account (read-only)' }).first(),
  ).toBeVisible({ timeout: 60_000 });
  const again = await auditLine(ben, /Tidy-up: delete 2 leftovers of this project/);
  await again.getByRole('button').first().click();
  await expect(ben.getByRole('dialog')).toContainText('2 leftovers deleted');
  await ben.keyboard.press('Escape');
  await ben.screenshot({ path: `${SHOTS}/c-c4-audit.png`, fullPage: true });

  // 7. The rhythm on the card: the next check is due in 7 days, and the last one is named.
  await ben.goto('/costs');
  await expect(tileValue(ben, 'Next check')).toHaveText(/^In \d+ days?$/, { timeout: 60_000 });
  await expect(tile(ben, 'Next check')).toContainText('Last check');
  // The old card's "last proof" button has no console home (row 59).
});
