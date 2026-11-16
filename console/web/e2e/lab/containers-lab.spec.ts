// Container images on the console (Goal 41, M3 slice 3.4): the checks of the old page's app/e2e/containers-lab.spec.ts.
// The old card put Check now and Approve in one person's hands; on the console Ben (ops) runs the check (it only reads
// the lab's repo and scans here) and asks to rebuild, and Mei (manager), who did not ask, approves it in Approvals (M5).
// Trivy runs as a throwaway docker container on this Mac; the bridge rebuilds the old image on the newest Amazon Linux
// base as a new tag, and Trivy and the Amazon Linux advisories look again. It needs docker on this Mac and the two
// sample images planted (lab/lab.sh containers plant), as lab/e2e.sh's step 6k sets them up. DF_E2E_CONTAINERS=1 runs
// it; DF_E2E_LAB=1 comes from lab/e2e.sh. The console draws the proof on the rebuild's Audit line (Goal 42, M3 slice
// 3.5: docs/FUTURE.md row 61): one field per image and one per library, so this spec reads it there. The old card's
// running rows and its "Which images hold a library?" search are not drawn on the console yet (row 61); this spec reads
// the same counts and results from the console's own card and job answers, so every check is kept.
import { writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { approveNewest, auditLine, field, LAB, note, SERVER, SHOTS, signedIn, tileValue } from './kit.ts';

const RUNNING = 'Work is running. This page follows it to its end.';
const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const STARTED = 'Approved. The work started; its page follows it.';

/** One sample image, as Trivy read it. */
interface ImageScan {
  tag: string;
  digest: string;
  os: string;
  scanned: boolean;
  counts: Record<string, number>;
  total: number;
}
/** One image that a rebuild would replace, by tag and by its new tag. */
interface RebuildOffer {
  tag: string;
  newTag: string;
  base: string;
  total: number;
}
/** One library that had a finding, and what the two sources say about the new image. */
interface ProofRow {
  name: string;
  was: string;
  now: string;
  /** The version that Trivy fixes it in (the old proof table's "Trivy fixed in"; row 61). */
  trivy: string;
  /** The version that the Amazon Linux advisories fix it in (the old table's second source; row 61). */
  alas: string;
  state: string;
}
interface ImageProof {
  tag: string;
  newTag: string;
  before: number;
  after: number;
  scanned: boolean;
  baseOk: boolean;
  rows: ProofRow[];
}
interface ContainerProof {
  results: { tag: string; newTag: string; status: string; note: string }[];
  images: ImageProof[];
  approver: string;
  approval: string;
}
/** The card's own answer: the same numbers the page draws. */
interface ContainersCard {
  repo: string;
  checked: boolean;
  at?: string;
  summary?: string;
  images?: ImageScan[];
  offers?: RebuildOffer[];
  set?: string;
  fresh?: boolean;
  proof?: ContainerProof;
  job?: { id: string };
}
/** The job's own answer: the results and the proof that its line's drawer draws (row 61). */
interface ContainerJob {
  state: string;
  error?: string;
  kind?: string;
  results?: { tag: string; newTag: string; status: string; note: string }[];
  proof?: ContainerProof;
  outcome?: string;
  ok?: boolean;
}

test.skip(
  !LAB || !process.env.DF_E2E_CONTAINERS,
  'Set DF_E2E_LAB=1 and DF_E2E_CONTAINERS=1 to rebuild the lab images (lab/e2e.sh does).',
);

/** The card's answer as the console gives it. */
async function card(page: Page): Promise<ContainersCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/containers`);
  if (answer.status() !== 200) throw new Error(`The console's containers answer is ${answer.status()}.`);
  return (await answer.json()) as ContainersCard;
}

/** One job's answer, by its id, from the console's own route: the rows and the proof the page does not draw. */
async function job(page: Page, id: string): Promise<ContainerJob> {
  const answer = await page.request.get(`${SERVER}/v1/operations/containers/jobs/${id}`);
  if (answer.status() !== 200) throw new Error(`The console's containers job answer is ${answer.status()}.`);
  return (await answer.json()) as ContainerJob;
}

/** Asks for the rebuild as Ben, then has Mei approve it: nothing runs before a manager who did not ask decides. */
async function askAndApprove(ben: Page, mei: Page): Promise<void> {
  await ben.locator('[data-action="container-rebuild"]').click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await approveNewest(mei, 'Rebuild container images');
  await expect(note(mei, STARTED)).toBeVisible({ timeout: 60_000 });
}

/**
 * The page follows work only from a read that sees it run: after the approval, read the card again until it does.
 * Returns the banner and the job's id. A rebuild takes minutes, so the banner is there while it runs.
 */
async function follow(page: Page): Promise<{ running: Locator; id: string }> {
  const running = page.getByRole('alert').filter({ hasText: RUNNING });
  await expect(async () => {
    await page.goto('/containers');
    await expect(running).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 3 * 60_000, intervals: [15_000] });
  const now = await card(page);
  if (!now.job?.id) throw new Error('The page shows the rebuild running, but the card names no job.');
  return { running, id: now.job.id };
}

test('lab: container images. Trivy finds the old image; one approval rebuilds it on the newest base; both sources agree; proof and audit', async ({
  browser,
}) => {
  test.setTimeout(45 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');

  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Containers page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/containers');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Containers');

  // 2. One click: Trivy (a throwaway docker container) scans the two sample images. Nothing is changed.
  await ben.locator('[data-action="container-check"]').click();
  await expect(note(ben, 'Check started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  const running = ben.getByRole('alert').filter({ hasText: RUNNING });
  await expect(running).toBeVisible({ timeout: 60_000 });
  const checking = (await card(ben)).job;
  if (!checking) throw new Error('The page shows the check running, but the card names no job.');
  await expect(running).toBeHidden({ timeout: 15 * 60_000 });
  const check = await job(ben, checking.id);
  // The bridge's check job names no kind (only a rebuild does), so its end is the proof here.
  expect(check.state).toBe('done');
  expect(check.error).toBeUndefined();
  // The check is over: its own button is back (the old card's container-check: enabled again).
  await expect(ben.locator('[data-action="container-check"]')).toBeVisible({ timeout: 30_000 });

  // 3. Two images. The old one carries the finding; the current one is clean in one source only, so the page never
  //    calls it an all-clear. (The old card's container-image data-scanned and data-total, and its summary.)
  const read = await card(ben);
  expect(read.images).toHaveLength(2);
  const old = read.images!.find((i) => i.tag === 'a-old')!;
  const current = read.images!.find((i) => i.tag === 'b-current')!;
  expect(old.scanned).toBe(true);
  expect(old.total).toBeGreaterThan(0);
  expect(current.total).toBe(0);
  const images = ben.getByRole('region', { name: 'Images' });
  await expect(images.getByRole('listitem')).toHaveCount(2);
  await expect(images.getByRole('listitem').filter({ hasText: 'a-old' })).toContainText(/known vulnerabilit/);
  await expect(images.getByRole('listitem').filter({ hasText: 'b-current' })).toContainText(
    'Trivy found none: one source',
  );
  expect(read.summary).toContain('not an all-clear');
  await expect(ben.getByRole('main')).toContainText('not an all-clear');
  await expect(tileValue(ben, 'Images')).toHaveText('2');
  await ben.screenshot({ path: `${SHOTS}/c-k1-found.png`, fullPage: true });

  // 4. One offer: only the old image, on the newest base. Ben asks; Mei approves. (The old card's one Approve.)
  const offers = read.offers ?? [];
  expect(offers).toHaveLength(1);
  expect(offers[0].tag).toBe('a-old');
  expect(offers[0].newTag).toBe(`${offers[0].tag}-on-${offers[0].base}`);
  await expect(ben.locator('[data-action="container-rebuild"]')).toContainText('rebuild 1 image');
  await askAndApprove(ben, mei);

  // 5. The rebuild: one image, a new tag; then Trivy and the advisories look again. The page follows the job to its
  //    end (the old card's container-running and container-done; their rows are in the job's own answer).
  const work = await follow(ben);
  const during = await job(ben, work.id);
  expect(during.kind).toBe('rebuild');
  await expect(work.running).toBeHidden({ timeout: 20 * 60_000 });
  const done = await job(ben, work.id);
  expect(done.state).toBe('done');
  expect(done.ok).toBe(true);
  expect(done.results).toHaveLength(1);
  expect(done.results![0].status).toBe('rebuilt'); // the old card's container-result data-status "rebuilt"
  await expect(async () => {
    expect((await card(ben)).images).toHaveLength(3);
  }).toPass({ timeout: 15 * 60_000, intervals: [10_000] });
  const after = await card(ben);
  expect(after.images).toHaveLength(3);
  expect(after.offers ?? []).toHaveLength(0); // the old card's container-approve: gone after the rebuild
  await expect(ben.locator('[data-action="container-rebuild"]')).toHaveCount(0);
  await expect(ben.getByRole('region', { name: 'Images' }).getByRole('listitem')).toHaveCount(3);
  await ben.screenshot({ path: `${SHOTS}/c-k2-rebuilt.png`, fullPage: true });

  // 6. The proof: every library that had a finding is fixed in both sources, the base is the newest, the new tag is
  //    there, and the old tag stays. (The old card's proof panel; row 61 draws it on the rebuild's Audit line.)
  expect(after.proof ?? done.proof).toBeTruthy();
  const proof = done.proof!;
  expect(proof.approver).toContain('TEST approval by agent'); // a test approval is never a human one (POLICY.md)
  const rows = proof.images.flatMap((i) => i.rows);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row.state).toBe('fixed');
  expect(done.outcome).toContain(`all ${rows.length} libraries`);
  const made = proof.images.find((i) => i.tag === 'a-old')!;
  expect(made.newTag).toBe(offers[0].newTag);
  expect(made.baseOk).toBe(true);
  expect(after.images!.some((i) => i.tag === 'a-old')).toBe(true); // each old tag stays
  // lab/e2e.sh's read-back reads ECR itself; this file keeps the count the page showed (the old spec wrote it too).
  writeFileSync(`${SHOTS}/containers-page.json`, JSON.stringify({ libraries: rows.length }));
  await ben.screenshot({ path: `${SHOTS}/c-k3-proof.png`, fullPage: true });

  // 7. The proof where the console shows it: the rebuild's Audit line and its detail drawer (the old page's
  //    "📦 Container rebuilds approved"; Goal 42, M3 slice 3.5: docs/FUTURE.md row 61). One field per image with its
  //    tag, its new tag, its result, whether Trivy read it and the known vulnerabilities before and after (the old
  //    card's proof row: data-scanned and data-total), then one field per library with its version before and after and
  //    the version that Trivy and the Amazon Linux advisories name (the old table's two "fixed in" columns).
  const line = await auditLine(mei, /Rebuild 1 image on the newest Amazon Linux base/);
  await expect(line).toContainText(`all ${rows.length} libraries`);
  await line.getByRole('button').first().click();
  const drawer = mei.getByRole('dialog');
  const result = done.results!.find((r) => r.tag === made.tag)!;
  await expect(field(drawer, `Image ${made.tag}`)).toHaveText(
    `New tag ${made.newTag}; result ${result.status}; scanned: ${made.scanned ? 'Yes' : 'No'}; known vulnerabilities before ${made.before}, after ${made.after}.`,
  );
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(rows.length);
  for (const [i, row] of rows.entries())
    await expect(field(drawer, `Library ${i + 1}`)).toHaveText(
      `${row.name}: was ${row.was || 'none'}, now ${row.now || 'none'}; Trivy ${row.trivy || 'none'}, advisories ${row.alas || 'none'}; ${row.state}.`,
    );
  await expect(field(drawer, 'Approved by')).toContainText('TEST approval by agent');
  await expect(field(drawer, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await mei.screenshot({ path: `${SHOTS}/c-k4-audit.png`, fullPage: true });
  await mei.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // 8. After a reload, from the log on disk: the last proof is still the card's, and the Audit has the line with the
  //    same library rows in its drawer (Goal 42, M3 slice 3.5: row 61).
  await ben.goto('/containers');
  expect((await card(ben)).proof!.images.flatMap((i) => i.rows)).toHaveLength(rows.length);
  await ben.goto('/audit');
  const afterReload = ben
    .getByRole('row')
    .filter({ hasText: /Rebuild 1 image on the newest Amazon Linux base/ })
    .first();
  await expect(afterReload).toBeVisible({ timeout: 60_000 });
  // The same library rows, from the log on disk (the old spec's proof-row count after a reload; row 61).
  await afterReload.getByRole('button').first().click();
  await expect(ben.getByRole('dialog').locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(rows.length);
});
