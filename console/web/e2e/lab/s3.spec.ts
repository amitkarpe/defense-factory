// S3 buckets on the console (Goal 41, M3 slice 3.3): the checks of the old page's app/e2e/s3.spec.ts.
// Ben (ops) runs the rule check (Prowler reads the whole lab account) and asks for the three fixes on this lab's two
// sample buckets; Mei (manager), who did not ask, approves them in Approvals (M5). Prowler checks the three rules
// again, and the bridge reads AWS back. It needs Prowler on this Mac and the two sample buckets planted
// (lab/lab.sh buckets plant), as lab/e2e.sh's step 6s sets them up, after its rule step (6r): the fixes that step
// asked are gone, so the card's ticked set is exactly these three. DF_E2E_S3=1 runs it; DF_E2E_LAB=1 comes from
// lab/e2e.sh. The console draws the tick boxes since #407; the per-fix result rows and the proof rows are not drawn on
// it yet (docs/FUTURE.md rows 41 and 57), so this spec reads the same results, read-back notes and proof rows from the
// console's own job answer, as the image port does, so every check is kept. The proof as a PDF is row 51.
import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { approveNewest, auditLine, field, LAB, note, SERVER, SHOTS, signedIn, tile } from './kit.ts';

const RUNNING = 'Work is running. This page follows it to its end.';
const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const STARTED = 'Approved. The work started; its page follows it.';
const FIXES = ['block-public', 'bucket-tls', 'bucket-versioning'] as const;
/** The Prowler rules of those three fixes, as the old proof named each row. */
const RULES = [
  's3_bucket_level_public_access_block',
  's3_bucket_secure_transport_policy',
  's3_bucket_object_versioning',
];

interface FixOffer {
  fix: string;
  label: string;
  ticked: boolean;
  targets: string[];
}
/** The card's own answer: the same counts and offers the page draws. */
interface RulesCard {
  counts?: { fail: number; fixable: number; ours: number };
  offers?: FixOffer[];
  job?: { id: string; kind: string };
  fresh?: boolean;
}
/** One fix's result, as the job's own answer names it. */
interface RuleResult {
  fix: string;
  resource: string;
  status: string;
  note: string;
}
/** One finding of the proof: what Prowler said before, and after. */
interface RuleRow {
  rule: string;
  resource: string;
  before: string;
  after: string;
  picked: boolean;
}
interface RuleProof {
  results: RuleResult[];
  rows: RuleRow[];
  approver: string;
  approval: string;
}
/** The job's own answer: the rows the page does not draw yet (rows 41 and 57). */
interface RuleJob {
  kind: string;
  state: string;
  results: RuleResult[];
  proof?: RuleProof;
  outcome?: string;
  ok?: boolean;
}

test.skip(
  !LAB || !process.env.DF_E2E_S3,
  'Set DF_E2E_LAB=1 and DF_E2E_S3=1 to fix the lab buckets (lab/e2e.sh does).',
);

/** The card's answer as the console gives it. */
async function card(page: Page): Promise<RulesCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/rules`);
  if (answer.status() !== 200) throw new Error(`The console's rules answer is ${answer.status()}.`);
  return (await answer.json()) as RulesCard;
}

/** One job's answer, by its id, from the console's own route: the results and proof rows the page does not draw. */
async function job(page: Page, id: string): Promise<RuleJob> {
  const answer = await page.request.get(`${SERVER}/v1/operations/rules/jobs/${id}`);
  if (answer.status() !== 200) throw new Error(`The console's rules job answer is ${answer.status()}.`);
  return (await answer.json()) as RuleJob;
}

test('lab: S3 buckets. Prowler finds the two sample buckets; three fixes after one approval; AWS and Prowler agree; proof and audit', async ({
  browser,
}) => {
  test.setTimeout(40 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Rules page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/rules');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Rules');

  // 2. One click: Prowler reads the whole lab account. Nothing is changed. (The old card's rule-running
  //    data-kind="check" and rule-done data-ok="true": the page follows the job, and the job's own answer says the
  //    same two things.)
  await ben.locator('[data-action="rule-check"]').click();
  await expect(note(ben, 'Check started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  const running = ben.getByRole('alert').filter({ hasText: RUNNING });
  await expect(running).toBeVisible({ timeout: 60_000 });
  const checking = (await card(ben)).job;
  if (!checking) throw new Error('The page shows the check running, but the card names no job.');
  expect(checking.kind).toBe('check');
  await expect(running).toBeHidden({ timeout: 20 * 60_000 });
  const check = await job(ben, checking.id);
  expect(check.kind).toBe('check');
  expect(check.state).toBe('done');
  expect(check.ok).toBe(true);

  // 3. Three offers, each only for this lab's sample buckets: a lacks all three settings, b lacks versioning. The other
  //    buckets are report only. (The old card's aria-checked: every one of the three is ticked, so one ask covers
  //    them.) The ticked set is exactly these three, because the rule step asked the two before them.
  const checked = await card(ben);
  const offer = (fix: string) => checked.offers?.find((o) => o.fix === fix);
  expect(offer('block-public')?.targets).toHaveLength(1); // the old card's data-targets "1"
  expect(offer('bucket-tls')?.targets).toHaveLength(1);
  expect(offer('bucket-versioning')?.targets).toHaveLength(2);
  for (const fix of FIXES) expect(offer(fix)?.ticked).toBe(true);
  // Own resource only: every target on offer is one of this lab's sample buckets.
  for (const o of checked.offers ?? []) for (const t of o.targets) expect(t).toContain('-sample-');
  const offers = ben.getByRole('region', { name: 'Fixes on offer' });
  await expect(
    offers.getByRole('listitem').filter({ hasText: 'Turn on Block Public Access for the bucket' }),
  ).toContainText('-sample-a-');
  const ticked = (checked.offers ?? []).filter((o) => o.ticked);
  expect(ticked.map((o) => o.fix).sort()).toEqual([...FIXES].sort());
  const changes = ticked.reduce((n, o) => n + o.targets.length, 0); // a fix on each resource: 1 + 1 + 2
  expect(changes).toBe(4);
  const fixable = Number(
    (/(\d+) can be fixed here/.exec(await tile(ben, "This project's").innerText()) ?? [])[1] ?? -1,
  );
  expect(fixable).toBe(checked.counts?.fixable);
  expect(fixable).toBeGreaterThanOrEqual(4);
  await expect(ben.locator('[data-action="rule-fix"]')).toContainText(`Ask to fix ${changes} findings`);
  await ben.screenshot({ path: `${SHOTS}/c-s1-findings.png`, fullPage: true });

  // 4. Ask, then one approval by a manager who did not ask. One change at a time; then Prowler checks again.
  await ben.locator('[data-action="rule-fix"]').click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  const mei = await signedIn(browser, 'Mei Lin');
  await approveNewest(mei, 'Fix rule findings');
  await expect(note(mei, STARTED)).toBeVisible({ timeout: 60_000 });
  await ben.goto('/rules');
  const fixing = ben.getByRole('alert').filter({ hasText: RUNNING });
  await expect(fixing).toBeVisible({ timeout: 60_000 });
  const working = (await card(ben)).job;
  if (!working) throw new Error('The page shows the fix running, but the card names no job.');
  expect(working.kind).toBe('fix');
  await expect(fixing).toBeHidden({ timeout: 15 * 60_000 });

  // 5. Every fix ran, one at a time, and AWS shows each setting: the old card's rule-result rows (data-status
  //    "fixed", "AWS shows it as on") and the old proof's picked rows (data-after "PASS"), from the job's own answer.
  const done = await job(ben, working.id);
  expect(done.state).toBe('done');
  expect(done.ok).toBe(true);
  expect(done.outcome).toContain('4 fixes on 2 resources made');
  expect(done.results).toHaveLength(4);
  for (const fix of FIXES) {
    const rows = done.results.filter((r) => r.fix === fix);
    expect(rows.length).toBeGreaterThanOrEqual(1);
    for (const row of rows) {
      expect(row.status).toBe('fixed');
      expect(row.note).toContain('AWS shows it');
    }
  }
  expect(done.results.find((r) => r.fix === 'block-public')?.note).toContain('AWS shows it as on');
  const proof = done.proof!;
  for (const rule of RULES) {
    const picked = proof.rows.filter((r) => r.picked && r.rule === rule);
    expect(picked.length).toBeGreaterThanOrEqual(1);
    for (const row of picked) expect(row.after).toBe('PASS');
  }
  // The three offers are gone: the settings are in place, and Prowler saw them pass in its new check.
  const later = await card(ben);
  for (const fix of FIXES) expect(later.offers?.find((o) => o.fix === fix)).toBeUndefined();
  for (const label of [
    'Turn on Block Public Access for the bucket',
    'Allow only encrypted (HTTPS) connections to the bucket',
    'Turn on versioning for the bucket',
  ])
    await expect(offers.getByRole('listitem').filter({ hasText: label })).toHaveCount(0);
  // lab/e2e.sh's read-back reads AWS itself; this file keeps the count the page showed (the old spec wrote it too).
  writeFileSync(`${SHOTS}/s3-page.json`, JSON.stringify({ changes }));
  await ben.screenshot({ path: `${SHOTS}/c-s2-fixed.png`, fullPage: true });

  // 6. The proof: the count, and the approval is the test approval, on the fix's Audit line (the old page's
  //    "🔧 Rule fixes approved" and its proof panel).
  const line = await auditLine(mei, /Rule fixes on this project's resources/);
  await expect(line).toContainText('4 fixes on 2 resources made');
  await line.getByRole('button').first().click();
  const drawer = mei.getByRole('dialog');
  await expect(drawer).toContainText('4 fixes on 2 resources made');
  await expect(field(drawer, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await mei.screenshot({ path: `${SHOTS}/c-s3-proof.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});
