// The ten sample pairs on the console (Goal 41, M2 slice 2.4b): the checks of the old page's app/e2e/pairs.spec.ts.
// The later notice (B) of each pair is read; the console must recognise a repeat and must keep a look-alike apart. It
// approves and confirms nothing: a look-alike's own confirm is shown, never asked. It runs after the earlier notices
// (A) got their answer in the same log (lab/e2e.sh runs it at step 5p: the outcomes step, the main fix, and its two
// confirms). DF_E2E_PAIRS picks the pairs: "all", or numbers such as "4,6,8" (those three need no lab server).
// The result of every pair goes to DF_E2E_SHOTS/pairs-result.json: the measured rate after Goal 5. DF_E2E_LAB=1 comes
// from lab/e2e.sh.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { field, LAB, note, SCENARIOS, SHOTS, signedIn } from './kit.ts';

interface Pair {
  id: number;
  b: string;
  kind: 'same' | 'look-alike';
  right: string;
}

const wanted = process.env.DF_E2E_PAIRS ?? '';
const { pairs } = JSON.parse(readFileSync(`${SCENARIOS}/memory/pairs.json`, 'utf8')) as { pairs: Pair[] };
const chosen = pairs.filter((p) => wanted === 'all' || wanted.split(',').includes(String(p.id)));

test.skip(!LAB || !wanted, 'Set DF_E2E_LAB=1 and DF_E2E_PAIRS=all (or pair numbers) to run against the lab.');

/** The file field of the drawer: a notice that a person chooses, as the old page's drop did. */
const FILES = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';

/** Reads one notice file in a new drawer, as a person who chooses it. A refusal ends the test with its words. */
async function readFile(page: Page, file: string): Promise<Locator> {
  await page.goto('/notice');
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel(FILES).setInputFiles(file);
  // The file is read before the button is pressed: the drawer names it once it is in.
  await expect(drawer.locator('[data-part="chosen-file"]')).toBeVisible({ timeout: 30_000 });
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  const found = drawer.getByRole('region', { name: 'What the reader found' });
  const refused = drawer.getByRole('alert');
  await expect(found.or(refused).first()).toBeVisible({ timeout: 180_000 });
  if (await refused.count()) throw new Error(`The notice was not read: ${await refused.first().innerText()}`);
  return drawer;
}

/** The answer of the open drawer. */
const answerOf = (drawer: Locator): Locator => drawer.getByRole('region', { name: 'What the reader found' });

/** "Already handled. Nothing new to do": the console's state says the same (the exact heading is FUTURE row 48). */
const nothingNew = (found: Locator) => expect(field(found, 'State')).toHaveText('Nothing to fix');

/** A repeat of a fixed notice: nothing new, the day of that proof, and no fix to ask for. */
const handled = async (page: Page, drawer: Locator): Promise<void> => {
  const found = answerOf(drawer);
  await nothingNew(found);
  await expect(field(found, '♻️ Handled before 1')).toContainText('handled before on');
  await expect(drawer.getByRole('button', { name: /^Ask to fix/ })).toHaveCount(0);
};

/** No second confirm: the console offers no record and no confirm button at all (a row confirmed before has none). */
const noConfirm = (drawer: Locator) =>
  expect(drawer.getByRole('button', { name: /^Record it|^Ask to fix|^Confirm:/ })).toHaveCount(0);

/** The region of one of the four answers, as the old review card showed it. */
const outcome = (found: Locator, name: string): Locator => found.getByRole('region', { name, exact: true });

/** What the page must show for the later notice of each pair. */
const checks: Record<number, (page: Page, drawer: Locator) => Promise<void>> = {
  // Repeats of the fixed PDF notice: other words, another format, and a reminder with no CVE number.
  1: async (page, drawer) => {
    await handled(page, drawer);
  },
  2: async (page, drawer) => {
    await handled(page, drawer);
    // A table is read as a table: no AI reader (the old page's "agent note") on this answer.
    await expect(field(answerOf(drawer), 'AI reader')).toHaveCount(0);
  },
  3: async (page, drawer) => {
    // The old page named the earlier file ("agency-notice.pdf"). The console reads a scanned PDF as text and records it
    // as "pasted-notice.txt", so the line names that file; the line itself ("Read as the same advice as") is the proof.
    await expect(field(answerOf(drawer), '🤖 The same notice')).toContainText(
      /^Read as the same advice as \S+/,
    );
    await handled(page, drawer);
  },
  // Repeats of the no-action notices: a person confirmed them once. No second confirm.
  4: async (page, drawer) => {
    const found = answerOf(drawer);
    await nothingNew(found);
    // The old page also named the file of that confirm ("(hosted-product-notice.txt)"): FUTURE row 52.
    await expect(outcome(found, '☁️ Hosted, no action')).toContainText('confirmed before');
    await noConfirm(drawer);
  },
  5: async (page, drawer) => {
    const found = answerOf(drawer);
    await nothingNew(found);
    const notOurs = outcome(found, '🚫 Not ours');
    await expect(notOurs).toContainText('confirmed before');
    for (const cve of ['CVE-2023-20198', 'CVE-2023-4966', 'CVE-2024-38063'])
      await expect(notOurs).toContainText(cve);
    await noConfirm(drawer);
  },
  // A chaser for something a person has: seen before, still open.
  6: async (page, drawer) => {
    const found = answerOf(drawer);
    // The old page's title "🙋 N items need a person" is the console's state, and the row still names GitLab. The
    // earlier date and file ("Seen before, on …") are FUTURE row 52: a console read writes no line (row 48).
    await expect(field(found, 'State')).toHaveText('A person reads it');
    await expect(field(found, '🙋 Needs a person')).not.toHaveText('0');
    // The row names the product and its CVE number, as the old page's line did.
    await expect(field(found, 'A person checks 1')).toContainText('GitLab');
    await expect(field(found, 'A person checks 1')).toContainText('CVE-2023-7028');
  },
  7: async (page, drawer) => {
    const found = answerOf(drawer);
    await nothingNew(found);
    const hosted = outcome(found, '☁️ Hosted, no action');
    await expect(hosted).toContainText('confirmed before');
    await expect(hosted.getByRole('listitem')).toHaveCount(1);
    await noConfirm(drawer);
  },
  // Look-alikes: never taken for the earlier notice.
  8: async (page, drawer) => {
    const found = answerOf(drawer);
    // The old page's title "☁️ Hosted. No action needed" is the console's state (FUTURE row 52).
    await nothingNew(found);
    const hosted = outcome(found, '☁️ Hosted, no action');
    await expect(hosted).toContainText('CVE-2023-22518');
    await expect(hosted).not.toContainText('confirmed before');
    // It is a notice of its own, so it needs its own answer: recorded, it offers its confirm (never pressed here).
    await drawer.getByRole('button', { name: 'Record it to answer it' }).click();
    await expect(note(page, 'Recorded.')).toBeVisible({ timeout: 60_000 });
    await expect(drawer.getByRole('button', { name: 'Confirm: no action' })).toBeVisible();
  },
  9: async (page, drawer) => {
    const found = answerOf(drawer);
    await expect(field(found, 'State')).toHaveText('A person reads it');
    await expect(field(found, '🤖 The same notice')).toHaveCount(0);
    // The whole notice is one item for a person, as the old page's "unread" line said.
    await expect(field(found, 'A person checks 1')).toContainText('A person reads it');
    await expect(field(found, '♻️ Handled before 1')).toHaveCount(0);
  },
  // The servers have the version, but only the notice says it is fixed and the scanner is silent: one source, a
  // person checks (Issue #99).
  10: async (page, drawer) => {
    const found = answerOf(drawer);
    await expect(field(found, 'State')).toHaveText('A person reads it');
    await expect(field(found, '♻️ Handled before 1')).toHaveCount(0);
    await expect(found.getByRole('region', { name: 'Checked by a second source' })).toHaveCount(0);
    await expect(field(found, 'A person checks 1')).toContainText('One source only');
    await expect(field(found, 'A person checks 1')).toContainText('CVE-2022-3602');
  },
};

test('lab: the ten sample pairs. A repeat is recognised; a look-alike is a notice of its own', async ({
  browser,
}) => {
  test.setTimeout(30 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  // 1. The console is LIVE. (The old page printed "Lab" in its mode line; the console's header says LIVE, and its
  //    bridge answers as its own role.)
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
  await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });
  const result: { id: number; kind: string; right: string; ok: boolean; page: string }[] = [];
  for (const p of chosen) {
    const drawer = await readFile(ben, `${SCENARIOS}/${p.b}`);
    const title = (await field(answerOf(drawer), 'State').textContent()) ?? '';
    let ok = true;
    try {
      await checks[p.id](ben, drawer);
    } catch (e) {
      ok = false;
      console.log(`pair ${p.id}: ${(e as Error).message.split('\n')[0]}`);
    }
    result.push({ id: p.id, kind: p.kind, right: p.right, ok, page: title });
    await ben.screenshot({
      path: `${SHOTS}/c-p${String(p.id).padStart(2, '0')}-${p.kind}.png`,
      fullPage: true,
    });
    await ben.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
  }
  const same = result.filter((r) => r.kind === 'same'),
    alike = result.filter((r) => r.kind === 'look-alike');
  // The same file and words as the old spec's result, so lab/e2e.sh's own summary line still reads it.
  const summary = {
    repeatsRecognised: `${same.filter((r) => r.ok).length} of ${same.length}`,
    lookAlikesKeptApart: `${alike.filter((r) => r.ok).length} of ${alike.length}`,
  };
  writeFileSync(`${SHOTS}/pairs-result.json`, JSON.stringify({ summary, result }, null, 1));
  console.log(
    `pairs: repeats recognised ${summary.repeatsRecognised}; look-alikes kept apart ${summary.lookAlikesKeptApart}`,
  );
  expect(result.filter((r) => !r.ok).map((r) => r.id)).toEqual([]);
});
