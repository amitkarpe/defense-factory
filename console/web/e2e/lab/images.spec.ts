// The monthly image on real lab servers, on the console (Goal 41, M3 slice 3.2): the checks of the old page's
// app/e2e/images.spec.ts. The old card put Make, Approve, Delete and Roll back in one person's hands; on the console
// every change waits for a manager who did not ask: Ben (ops) asks, Mei (manager) approves in Approvals (M5), and the
// bridge does the work. lab/e2e.sh runs this spec twice: DF_E2E_IMAGES=replace (two images, so one is old, then a
// replace one server at a time) and DF_E2E_IMAGES=rollback (the old image deleted, then the servers go back), and it
// reads AWS back between them from the two files this spec writes (lab/tools/image-readback.py, which this run owns).
// DF_E2E_LAB=1 comes from lab/e2e.sh. The card's per-server progress rows and its job's own note are not drawn on the
// console yet: the spec reads them from the console's own card and job answers (docs/FUTURE.md row 58, the running
// rows). The proof is drawn on each line's Audit drawer (Goal 42, M3 slice 3.3: row 58), so the spec reads it there
// too, for the replace, the roll-back and the made image.
import { writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  approveNewest,
  auditLine,
  field,
  LAB,
  linesOf,
  note,
  SERVER,
  server,
  SHOTS,
  signedIn,
  tileValue,
} from './kit.ts';

const PART = process.env.DF_E2E_IMAGES ?? '';
const A = server('a');
const B = server('b');
const SERVERS = [A, B];
const LONG = 35 * 60_000;
const RUNNING = 'Work is running. This page follows it to its end.';
const ASKED = 'Asked. A manager who did not ask decides, in Approvals.';
const STARTED = 'Approved. The work started; its page follows it.';

/** One server and the image it runs from, as the bridge names them. */
interface ServerImage {
  server: string;
  image: string;
  patch?: { missing: number; restartPending: number };
}
/** One server's row of a replace or a roll-back. */
interface Result {
  server: string;
  from: string;
  to: string;
  status: string;
  note: string;
}
interface ImageProof {
  kind: string;
  image: string;
  results: Result[];
  before: ServerImage[];
  after: ServerImage[];
  approver: string;
  approval: string;
}
/** The card's own answer: the same numbers the page draws. */
interface ImageCard {
  servers: ServerImage[];
  images: { name: string; state: string }[];
  newest?: string;
  summary: string;
  due: { at: string; overdue: boolean };
  old: string[];
  replace: string[];
  rollback: { server: string; to: string }[];
  job?: { id: string; kind: string };
}
/** The job's own answer: the progress rows, the note, and the proof (now drawn on the line's Audit drawer, row 58). */
interface ImageJob {
  kind: string;
  state: string;
  note: string;
  results: Result[];
  proof?: ImageProof;
  outcome?: string;
  ok?: boolean;
}

test.skip(
  !LAB || !PART,
  'Set DF_E2E_LAB=1 and DF_E2E_IMAGES=replace|rollback to change the lab images (lab/e2e.sh does).',
);

/** The card's answer as the console gives it. */
async function card(page: Page): Promise<ImageCard> {
  const answer = await page.request.get(`${SERVER}/v1/operations/images`);
  if (answer.status() !== 200) throw new Error(`The console's images answer is ${answer.status()}.`);
  return (await answer.json()) as ImageCard;
}

/** One job's answer, by its id, from the console's own route: no page draws these rows yet. */
async function job(page: Page, id: string): Promise<ImageJob> {
  const answer = await page.request.get(`${SERVER}/v1/operations/images/jobs/${id}`);
  if (answer.status() !== 200) throw new Error(`The console's images job answer is ${answer.status()}.`);
  return (await answer.json()) as ImageJob;
}

/** Asks for one change as Ben, then has Mei approve it: nothing runs before a manager who did not ask decides. */
async function askAndApprove(ben: Page, mei: Page, action: string, name: string): Promise<void> {
  await ben.locator(`[data-action="${action}"]`).click();
  await expect(note(ben, ASKED)).toBeVisible({ timeout: 30_000 });
  await approveNewest(mei, name);
  await expect(note(mei, STARTED)).toBeVisible({ timeout: 60_000 });
}

/**
 * The page follows a change only from a read that sees it run: after the approval, read the card again until it does.
 * Returns the banner (the old card's image-running), the job's id and its kind. A change that ends in seconds (the
 * delete) is waited for on its own Audit line instead.
 */
async function follow(page: Page): Promise<{ running: Locator; id: string; kind: string }> {
  const running = page.getByRole('alert').filter({ hasText: RUNNING });
  await expect(async () => {
    await page.goto('/images');
    await expect(running).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 3 * 60_000, intervals: [15_000] });
  const now = await card(page);
  if (!now.job?.id) throw new Error('The page shows work running, but the card names no job.');
  return { running, id: now.job.id, kind: now.job.kind };
}

test('lab: monthly image. Two images from the patched builder; a manager approves; one server at a time; proof', async ({
  browser,
}) => {
  test.skip(PART !== 'replace', 'the other part (DF_E2E_IMAGES=rollback).');
  test.setTimeout(100 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');

  // 1. The console is LIVE (the old page's mode line said "Lab"), and the Images page is the old card.
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await ben.goto('/images');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Images');
  await expect(
    ben.getByRole('navigation', { name: 'Console' }).getByText('Operations', { exact: true }),
  ).toBeVisible();

  // No image yet (the old card's image-summary), so every server runs the base image, an image is due now, and
  // there is nothing to approve.
  const labImages = ben.getByRole('region', { name: 'Lab images' });
  const servers = ben.getByRole('region', { name: 'Servers' });
  await expect(labImages).toContainText('No image yet.', { timeout: 60_000 });
  const fresh = await card(ben);
  expect(fresh.summary).toBe('No image yet.');
  for (const s of SERVERS) {
    expect(fresh.servers.find((x) => x.server === s)?.image).toBe('base image');
    await expect(servers.getByRole('listitem').filter({ hasText: s })).toContainText('Base image');
  }
  expect(fresh.due.overdue).toBe(true); // no image yet: one is due now
  await expect(tileValue(ben, 'Next image')).toHaveText('Now');
  await expect(ben.locator('[data-action="image-replace"]')).toHaveCount(0); // nothing to approve without an image
  await ben.screenshot({ path: `${SHOTS}/c-i1-no-image.png`, fullPage: true });

  // 2. Two images of the patched builder, so that the first is an old image. The job's own answer says it ended, and
  //    that the builder is online again (the old card's image-done: data-ok, and those words).
  const names: string[] = [];
  for (const n of [1, 2]) {
    await askAndApprove(ben, mei, 'image-make', 'Make this month’s image');
    const work = await follow(ben);
    expect(work.kind).toBe('make');
    if (n === 1) await ben.screenshot({ path: `${SHOTS}/c-i2-making.png`, fullPage: true });
    await expect(work.running).toBeHidden({ timeout: LONG });
    const made = await job(ben, work.id);
    expect(made.state).toBe('done');
    expect(made.ok).toBe(true);
    expect(made.outcome).toContain('is online again');
    const after = await card(ben);
    expect(after.images).toHaveLength(n);
    names.push(after.newest!);
    await expect(labImages.getByRole('listitem')).toHaveCount(n);
    await expect(labImages.getByRole('listitem').filter({ hasText: '· newest' })).toContainText(
      after.newest!,
    );
  }
  expect(names[0]).not.toBe(names[1]);
  expect(names[1]).toBeTruthy();
  // The newest image is ready to use: the old card's image-item data-state="available".
  expect((await card(ben)).images.find((i) => i.name === names[1])?.state).toBe('available');
  await expect(labImages.getByRole('listitem').filter({ hasText: names[1] })).toContainText('Ready');
  await expect(ben.getByRole('main')).toContainText(
    'The newest image is ready. 2 servers do not run from it yet.',
  );
  expect((await card(ben)).due.overdue).toBe(false); // the next image is due in 30 days
  await expect(tileValue(ben, 'Next image')).toHaveText(/^In \d+ days?$/);
  await expect(tileValue(ben, 'Servers not on it')).toHaveText('2 of 2');
  await expect(ben.locator('[data-action="image-delete"]')).toContainText('1 old image');
  await ben.screenshot({ path: `${SHOTS}/c-i3-image-ready.png`, fullPage: true });

  // 3. A manager approves the replace. Server b first; the builder, server a, waits until b is replaced and checked
  //    (the old card's image-result rows, read from the job's own answer: the page draws no such row yet).
  await askAndApprove(ben, mei, 'image-replace', 'Replace servers with the newest image');
  const work = await follow(ben);
  expect(work.kind).toBe('replace');
  const during = await job(ben, work.id);
  expect(during.results.find((r) => r.server === B)?.status).toMatch(/replacing|checking/);
  expect(during.results.find((r) => r.server === A)?.status).toBe('waiting');
  await ben.screenshot({ path: `${SHOTS}/c-i4-replacing.png`, fullPage: true });
  await expect(work.running).toBeHidden({ timeout: LONG });

  const done = await job(ben, work.id);
  expect(done.kind).toBe('replace');
  expect(done.ok).toBe(true);
  const replaced = await card(ben);
  const after: Record<string, { image: string }> = {};
  for (const s of SERVERS) {
    expect(done.results.find((r) => r.server === s)?.status).toBe('replaced');
    expect(done.results.find((r) => r.server === s)?.note).toContain(
      'Patch scan: 0 missing, 0 waiting for a restart',
    );
    expect(replaced.servers.find((x) => x.server === s)?.image).toBe(names[1]);
    await expect(servers.getByRole('listitem').filter({ hasText: s })).toContainText(names[1]);
    after[s] = { image: names[1] };
  }
  await expect(ben.getByRole('main')).toContainText('2 servers run from the newest image.');
  await expect(tileValue(ben, 'Servers not on it')).toHaveText('0 of 2');
  await expect(ben.locator('[data-action="image-replace"]')).toHaveCount(0);
  // lab/e2e.sh's read-back reads this file: each server's image, and the images this run made, oldest first.
  writeFileSync(`${SHOTS}/images-page-replaced.json`, JSON.stringify({ servers: after, images: names }));
  await ben.screenshot({ path: `${SHOTS}/c-i5-replaced.png`, fullPage: true });

  // 4. The proof: how it ended, the image and the approver, and each server's image and patch state before and
  //    after (the old card's proof panel, read from the job's own answer).
  const proof = done.proof!;
  expect(proof.kind).toBe('replace');
  expect(done.outcome).toBe('Replaced and checked 2 servers, one at a time.');
  expect(proof.image).toBe(names[1]);
  expect(proof.approval).toBe('TEST'); // a test approval is never a human one (POLICY.md)
  expect(proof.approver).toContain('TEST approval by agent');
  expect(proof.approver).toContain('Mei Lin'); // the manager who decided it, as the console names her
  for (const s of SERVERS) {
    const row = (list: ServerImage[]) => list.find((x) => x.server === s);
    expect(proof.results.find((r) => r.server === s)?.status).toBe('replaced');
    expect(row(proof.before)?.image).toBe('base image'); // the old proof's data-from
    expect(row(proof.after)?.image).toBe(names[1]); // data-after
    expect(row(proof.after)?.patch?.missing).toBe(0); // data-after-missing
    expect(row(proof.after)?.patch?.restartPending).toBe(0); // data-after-pending: the new server started from it
  }
  // The same proof on the replace's Audit line and its detail drawer (Goal 42, M3 slice 3.3: docs/FUTURE.md row 58):
  // the approved image, and each server's image and patch state before and after, with its result.
  const line = await auditLine(ben, /Replace 2 servers with image /);
  await expect(line).toContainText(`Replace 2 servers with image ${names[1]}, one at a time`);
  await expect(line).toContainText('Replaced and checked 2 servers, one at a time.');
  await line.getByRole('button').first().click();
  const drawer = ben.getByRole('dialog');
  await expect(field(drawer, 'Proof')).toHaveText('Replaced and checked 2 servers, one at a time.');
  await expect(field(drawer, 'Approved image')).toHaveText(names[1]);
  for (const s of SERVERS) {
    const b = proof.before.find((x) => x.server === s)?.patch;
    const count = (name: 'missing' | 'restartPending') => (b ? String(b[name]) : 'not read');
    await expect(field(drawer, `Server ${s}`)).toHaveText(
      `Image before Base image, after ${names[1]}; missing before ${count('missing')}, after 0; waiting for a restart before ${count('restartPending')}, after 0. Result: replaced.`,
    );
  }
  await expect(field(drawer, 'Approved by')).toContainText('Mei Lin');
  await expect(field(drawer, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await ben.screenshot({ path: `${SHOTS}/c-i6-proof.png`, fullPage: true });
  await ben.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  // The proof's "Print or save as PDF" is on the drawer (Goal 42, M2 slice 2.3: docs/FUTURE.md row 51).
});

test('lab: monthly image. The old image is deleted; a manager approves a roll-back; audit', async ({
  browser,
}) => {
  test.skip(PART !== 'rollback', 'the other part (DF_E2E_IMAGES=replace).');
  test.setTimeout(60 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  const mei = await signedIn(browser, 'Mei Lin');
  await ben.goto('/images');
  await expect(ben.getByRole('heading', { level: 1 })).toHaveText('Images');
  const labImages = ben.getByRole('region', { name: 'Lab images' });
  const servers = ben.getByRole('region', { name: 'Servers' });
  await expect(ben.getByRole('main')).toContainText('2 servers run from the newest image.', {
    timeout: 60_000,
  });
  const newest = (await card(ben)).newest!;
  expect(newest).toBeTruthy();

  // 1. Delete the old images: the first image, which no server runs from. The newest one stays. The delete ends in
  //    seconds, so its own line is the wait; its outcome carries the read-back (the old card's image-done words).
  await expect(labImages.getByRole('listitem')).toHaveCount(2);
  await expect(ben.locator('[data-action="image-delete"]')).toContainText('1 old image');
  await askAndApprove(ben, mei, 'image-delete', 'Delete old images');
  const deleted = await auditLine(
    mei,
    /Read back from AWS: 1 image and 1 snapshot of this project left\./,
    10 * 60_000,
  );
  await expect(deleted).toContainText('Deleted 1 image and 1 snapshot.');
  await expect(async () => {
    await ben.goto('/images');
    await expect(labImages.getByRole('listitem')).toHaveCount(1, { timeout: 5_000 });
  }).toPass({ timeout: 10 * 60_000, intervals: [15_000] });
  await expect(labImages.getByRole('listitem').first()).toContainText(newest);
  await expect(ben.locator('[data-action="image-delete"]')).toHaveCount(0); // the newest image is not an old image
  await ben.screenshot({ path: `${SHOTS}/c-i7-old-deleted.png`, fullPage: true });

  // 2. Roll back the replace: both servers go back to the image they had, one at a time. The last one replaced goes
  //    back first (server a; the old card's image-result rows, read from the job's own answer).
  await askAndApprove(ben, mei, 'image-rollback', 'Roll back servers');
  const work = await follow(ben);
  expect(work.kind).toBe('roll-back');
  const during = await job(ben, work.id);
  expect(during.results.find((r) => r.server === A)?.status).toMatch(/replacing|checking/);
  expect(during.results.find((r) => r.server === B)?.status).toBe('waiting');
  await ben.screenshot({ path: `${SHOTS}/c-i8-rolling-back.png`, fullPage: true });
  await expect(work.running).toBeHidden({ timeout: LONG });

  const back = await job(ben, work.id);
  expect(back.kind).toBe('roll-back');
  expect(back.ok).toBe(true);
  const done = await card(ben);
  for (const s of SERVERS) {
    expect(back.results.find((r) => r.server === s)?.status).toBe('replaced');
    expect(done.servers.find((x) => x.server === s)?.image).toBe('base image');
    await expect(servers.getByRole('listitem').filter({ hasText: s })).toContainText('Base image');
  }
  await expect(ben.locator('[data-action="image-rollback"]')).toHaveCount(0); // a roll-back is not rolled back
  await expect(ben.locator('[data-action="image-replace"]')).toBeVisible(); // the image is still there: Approve can replace again
  const rolled: Record<string, { image: string }> = {};
  for (const s of SERVERS) rolled[s] = { image: done.servers.find((x) => x.server === s)!.image };
  writeFileSync(
    `${SHOTS}/images-page-rolled-back.json`,
    JSON.stringify({ servers: rolled, images: done.images.map((i) => i.name) }),
  );
  await ben.screenshot({ path: `${SHOTS}/c-i9-rolled-back.png`, fullPage: true });

  // 3. The proof of the roll-back: how it ended, and each server back on the image it had.
  const proof = back.proof!;
  expect(proof.kind).toBe('roll-back'); // the old card's image-proof data-kind
  expect(back.outcome).toBe('Rolled back and checked 2 servers, one at a time.');
  for (const s of SERVERS) {
    expect(proof.before.find((x) => x.server === s)?.image).toBe(newest);
    expect(proof.after.find((x) => x.server === s)?.image).toBe('base image');
  }

  // 4. From the log on disk, on the Audit page: every step left a line, and the proof opens from its line (the old
  //    page's Audit tab and its "Open proof" button).
  await ben.goto('/audit');
  expect(await linesOf(ben, 'image-made')).toBe(2); // the old page's two "📸 Image made" lines
  const line = await auditLine(ben, /Roll back 2 servers to the image before/);
  await expect(line).toContainText('image-rollback'); // the line's kind
  await expect(line).toContainText('Rolled back and checked 2 servers, one at a time.');
  await line.getByRole('button').first().click();
  const drawer = ben.getByRole('dialog');
  await expect(drawer).toContainText('Rolled back and checked 2 servers, one at a time.');
  // The roll-back's proof on the drawer (Goal 42, M3 slice 3.3: docs/FUTURE.md row 58): the image the servers went
  // back to, and each server's image and patch state before and after.
  await expect(field(drawer, 'Back to')).toHaveText('Base image');
  for (const s of SERVERS) {
    const b = proof.before.find((x) => x.server === s)?.patch;
    const a = proof.after.find((x) => x.server === s)?.patch;
    const count = (state: typeof b, name: 'missing' | 'restartPending') =>
      state ? String(state[name]) : 'not read';
    await expect(field(drawer, `Server ${s}`)).toHaveText(
      `Image before ${newest}, after Base image; missing before ${count(b, 'missing')}, after ${count(a, 'missing')}; waiting for a restart before ${count(b, 'restartPending')}, after ${count(a, 'restartPending')}. Result: replaced.`,
    );
  }
  await expect(field(drawer, 'Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await ben.screenshot({ path: `${SHOTS}/c-i10-audit.png`, fullPage: true });
  await ben.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  // The other lines of the step: the make that said the builder is online again, and the delete. The make's proof is
  // on its drawer too (Goal 42, M3 slice 3.3: docs/FUTURE.md row 58).
  const made = await auditLine(ben, /is online again/);
  await expect(made).toBeVisible();
  await made.getByRole('button').first().click();
  await expect(field(drawer, 'Image')).toHaveText(newest);
  await expect(field(drawer, 'Available')).toHaveText('Yes');
  await expect(field(drawer, 'Builder online again')).toHaveText('Yes');
  await expect(field(drawer, 'Finished')).toHaveText(/\d{1,2} \w{3} \d{4}, \d{2}:\d{2}:\d{2}/);
  await ben.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  const removed = await auditLine(ben, /Deleted 1 image and 1 snapshot/);
  await expect(removed).toBeVisible();
  // The proof's "Print or save as PDF" is on the drawer (Goal 42, M2 slice 2.3: docs/FUTURE.md row 51).
});
