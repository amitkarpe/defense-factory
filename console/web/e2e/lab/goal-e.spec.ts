// Goal E, milestone 5 (#533): the whole container-image loop on ONE real lab repo, in the account that has Amazon Inspector.
//   check (Trivy + Inspector, two sources) -> one proposed fix per image -> approve: the proposal is ONE file in a DF-owned folder
//   -> approve: a candidate image with a NEW tag (the old tag stays) -> Inspector scans the candidate -> before and after, judged by the fixed rule.
// A person asks, a different person approves (a test approval by an agent: never a human one, POLICY.md). Nothing is pushed to any other
// repository and no pull request is opened. "Could not be scanned" is NOT PROVEN, never clean: the spec checks that the page says so.
//
// Run by hand after: lab/lab.sh containers plant (DF_LAB_PROFILE=amit), lab/hand-trial.sh (same profile, DF_PROPOSALS_DIR set), and
//   DF_E2E_LAB=1 DF_E2E_GOALE=1 DF_E2E_PEOPLE=<the trial's test people file> DF_PROPOSALS_DIR=<same folder> DF_E2E_SHOTS=<folder>
//   DF_CONSOLE_PORT=<page port> npx playwright test e2e/lab/goal-e.spec.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { judgeCandidate } from '../../../../app/src/core/image-fix.ts';
import type { ImageScan } from '../../../../app/src/core/containers.ts';
import { approveNewest, note, SERVER, SHOTS, signedIn } from './kit.ts';

const RUNNING = 'Work is running. This page follows it to its end.';
const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const PROPOSALS = process.env.DF_PROPOSALS_DIR ?? '';
const ASKER = process.env.DF_E2E_ASKER ?? 'Amit';
const APPROVER = process.env.DF_E2E_APPROVER ?? 'Kishore';

interface Card {
  checked: boolean;
  images?: ImageScan[];
  inspector?: ImageScan[];
  offers?: { tag: string; newTag: string }[];
  proposals?: { tag: string; kind: string; candidate: string }[];
  fresh?: boolean;
  job?: { id: string };
}
interface Job {
  state: string;
  kind?: string;
  ok?: boolean;
  outcome?: string;
  results?: { tag: string; newTag: string; status: string; note: string }[];
}

test.skip(
  !process.env.DF_E2E_LAB || !process.env.DF_E2E_GOALE || !PROPOSALS,
  'Set DF_E2E_LAB=1, DF_E2E_GOALE=1 and DF_PROPOSALS_DIR (see the top of this file).',
);

const card = async (page: Page): Promise<Card> => {
  const r = await page.request.get(`${SERVER}/v1/operations/containers`);
  if (r.status() !== 200) throw new Error(`The console's containers answer is ${r.status()}.`);
  return (await r.json()) as Card;
};
const job = async (page: Page, id: string): Promise<Job> =>
  (await (await page.request.get(`${SERVER}/v1/operations/containers/jobs/${id}`)).json()) as Job;

/** Presses Check now and waits for its job to end (Trivy runs as a throwaway docker container on this Mac; Inspector is read). */
async function check(page: Page): Promise<void> {
  await page.goto('/containers');
  await page.locator('[data-action="container-check"]').click();
  await expect(note(page, 'Check started. This page follows it.')).toBeVisible({ timeout: 30_000 });
  const running = page.getByRole('alert').filter({ hasText: RUNNING });
  await expect(running).toBeVisible({ timeout: 60_000 });
  await expect(running).toBeHidden({ timeout: 15 * 60_000 });
  await page.goto('/containers');
}

test('lab: Goal E. Two sources find, one proposal becomes a file, one candidate gets a new tag, Inspector judges before and after', async ({
  browser,
}) => {
  test.setTimeout(3 * 60 * 60_000); // setup and rebuild, then past Inspector's 60-minute settle window (readInspector never counts a younger read)
  const ask = await signedIn(browser, ASKER);
  const boss = await signedIn(browser, APPROVER);
  const log: string[] = [];
  const say = (line: string) => {
    log.push(line);
    console.log(line);
  };

  // 1. Check: Trivy and Amazon Inspector read the repo. Nothing is changed.
  await ask.goto('/');
  await expect(ask.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await check(ask);
  const first = await card(ask);
  expect(first.images).toHaveLength(2);
  const before = first.inspector?.find((i) => i.tag === 'a-old');
  const clean = first.inspector?.find((i) => i.tag === 'b-current');
  if (!before)
    throw new Error(
      'Inspector gave no answer for a-old: is Inspector on in this account, and did the scan finish?',
    );
  expect(before.scanned).toBe(true);
  expect(before.total).toBeGreaterThan(0);
  say(
    `before: a-old, Inspector ${before.total} findings (critical ${before.counts.CRITICAL}, high ${before.counts.HIGH}); Trivy ${first.images!.find((i) => i.tag === 'a-old')!.total}`,
  );
  // An image with no findings list is "could not be scanned": the page never calls it clean.
  if (clean && !clean.scanned) {
    say(`b-current: Inspector gave no list: ${clean.error} (NOT PROVEN, not clean)`);
    await expect(ask.getByRole('main')).toContainText(/could not be scanned/i);
  }
  await ask.screenshot({ path: `${SHOTS}/goal-e-1-found.png`, fullPage: true });

  // 2. One proposal as a FILE: asked by one person, approved by another. The file is the whole result; no push, no pull request.
  expect(first.proposals ?? []).not.toHaveLength(0);
  const filesBefore = existsSync(PROPOSALS) ? readdirSync(PROPOSALS).length : 0;
  await ask.locator('[data-action="container-propose"]').click();
  await expect(note(ask, ASKED)).toBeVisible({ timeout: 30_000 });
  await approveNewest(boss, 'Write proposed Dockerfile changes as files');
  await expect(async () => {
    expect(existsSync(PROPOSALS) ? readdirSync(PROPOSALS).length : 0).toBeGreaterThan(filesBefore);
  }).toPass({ timeout: 2 * 60_000, intervals: [3_000] });
  const files = readdirSync(PROPOSALS).filter((f) => f.endsWith('.md'));
  const text = readFileSync(`${PROPOSALS}/${files[0]}`, 'utf8');
  expect(text).toContain('did NOT push this');
  expect(text).toContain('REAL: read from the lab account');
  say(`proposal files: ${files.join(', ')}`);

  // 3. One candidate with a NEW tag (the old tag stays), after one approval by a different person.
  await check(ask);
  const second = await card(ask);
  expect(second.offers ?? []).not.toHaveLength(0);
  const offer = second.offers!.find((o) => o.tag === 'a-old')!;
  expect(offer.newTag).not.toBe('a-old');
  await ask.locator('[data-action="container-rebuild"]').click();
  await expect(note(ask, ASKED)).toBeVisible({ timeout: 30_000 });
  await approveNewest(boss, 'Rebuild container images');
  await expect(note(boss, 'Approved. The work started; its page follows it.')).toBeVisible({
    timeout: 60_000,
  });
  const running = ask.getByRole('alert').filter({ hasText: RUNNING });
  await expect(async () => {
    await ask.goto('/containers');
    await expect(running).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 3 * 60_000, intervals: [15_000] });
  const id = (await card(ask)).job!.id;
  await expect(running).toBeHidden({ timeout: 25 * 60_000 });
  const done = await job(ask, id);
  expect(done.state).toBe('done');
  expect(done.results?.[0]?.status).toBe('rebuilt');
  say(`candidate: ${offer.newTag} (${done.outcome ?? ''})`);

  // 4. Inspector scans the candidate on push. Read again until it answers. readInspector does not count a read younger than SETTLE_MS (60 minutes), so the loop runs up to 90 minutes, a read every 2 minutes. Inspector can ADD findings after the
  // registry says the scan is complete (seen on a-old: 58 then 397 with the same completion time), so an answer counts only when two
  // reads, two minutes apart, give the same total. Then judge by the fixed rule.
  let after: ImageScan | undefined;
  let last = -1;
  for (let i = 0; i < 45 && !after; i++) {
    await check(ask);
    const row = (await card(ask)).inspector?.find((x) => x.tag === offer.newTag);
    if (row?.scanned && row.total === last) after = row;
    else if (i === 44)
      say(
        `candidate ${offer.newTag}: Inspector gave no stable list in 45 reads: ${row?.error ?? `total ${row?.total}, last ${last}`} (NOT PROVEN)`,
      );
    else {
      last = row?.scanned ? row.total : -1;
      await ask.waitForTimeout(120_000);
    }
  }
  const now = await card(ask);
  expect(now.images!.some((i) => i.tag === 'a-old')).toBe(true); // the old tag stays
  const verdict = after
    ? judgeCandidate(before, after)
    : { verdict: 'not proven', text: 'Inspector gave no readable answer for the candidate.' };
  say(`before and after: ${verdict.verdict}: ${verdict.text}`);
  writeFileSync(
    `${SHOTS}/goal-e-result.json`,
    JSON.stringify(
      {
        before: { tag: before.tag, total: before.total, counts: before.counts },
        candidate: offer.newTag,
        after: after ? { total: after.total, counts: after.counts } : null,
        verdict,
      },
      null,
      2,
    ),
  );
  writeFileSync(`${SHOTS}/goal-e-steps.txt`, `${log.join('\n')}\n`);
  await ask.screenshot({ path: `${SHOTS}/goal-e-2-candidate.png`, fullPage: true });
  // No stable list is a real answer, and it is NOT PROVEN: the verdict says so and the page names the image as one that could not be scanned.
  // (An image with no finding comes back from the registry as an empty basic-scan answer, which this reader never takes for "clean".)
  if (!after) await expect(ask.getByRole('main')).toContainText(/could not be scanned|not proven/i);
  else expect(verdict.verdict).not.toBe('unread');
});
