// Goal C, milestone 4 (#444): a real fix closes one scanner finding, driven with no hands on the lab console (lab/scan-fix.sh starts it).
// The answer of the `scan-oss` command (every finding that has a fix and is HIGH or CRITICAL) is dropped alone on the Notice page, recorded,
// the group of ONE package is asked for and approved, the real `update-packages` fix runs on the lab servers, and the Audit line names it.
// lab/scan-fix.sh scans again afterwards and diffs the two answers. Runs only from there: DF_E2E_LAB=1, DF_SCANFIX=1, DF_SCANFIX_ANSWER
// (the saved answer), DF_SCANFIX_PKG (the package) and DF_SCANFIX_OUT (the folder for the pictures and picked.txt).
// Milestone 5: the first test also reads the scan answer in light and dark BEFORE the fix and keeps its groups (groups-before.json). lab/scan-fix.sh then
// runs this file again with DF_SCANFIX_AFTER (the answer of the second scan): the second test reads that answer in light and dark and compares the groups.
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { approveNewest, auditIds, auditLine, field, LAB, note, readNotice, signedIn } from './kit.ts';

const OUT = process.env.DF_SCANFIX_OUT ?? '';
const ANSWER = process.env.DF_SCANFIX_ANSWER ?? '';
const PKG = process.env.DF_SCANFIX_PKG ?? '';
const AFTER = process.env.DF_SCANFIX_AFTER ?? '';

test.skip(
  !LAB || !process.env.DF_SCANFIX || !OUT || !ANSWER || !PKG,
  'Set DF_E2E_LAB=1, DF_SCANFIX=1, DF_SCANFIX_OUT, DF_SCANFIX_ANSWER and DF_SCANFIX_PKG to run this (lab/scan-fix.sh does).',
);

/** A picture named for what it is: REAL means the lab servers and the lab bridge, never the sample data. */
const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `${OUT}/REAL-${name}.png`, fullPage: true });

/** The fix groups a drawer shows ("openssl → 1:3.2.2-1.amzn2023" and so on), from its "Fix n" fields. Only the first 200 rows of a scan are read. */
const groupsOf = async (drawer: Locator): Promise<string[]> =>
  (
    await drawer
      .locator('dt', { hasText: /^Fix \d+ · / })
      .locator('xpath=following-sibling::dd[1]')
      .allInnerTexts()
  ).map((t) =>
    t
      .replace(/\s+/g, ' ')
      .replace(/ on \d+ servers? .*$/, '')
      .trim(),
  );

/** The answer read in the drawer, light and dark (the look the person chose is saved as the switch in the header saves it, and the page is opened again).
 * The picture is taller than the screen and the reading is at its top, so the groups show. Returns the drawer (in the look of the last one) and its groups. */
async function readInBothLooks(
  page: Page,
  file: string,
  when: 'before' | 'after',
  last: 'light' | 'dark',
): Promise<{ drawer: Locator; groups: string[] }> {
  let out: { drawer: Locator; groups: string[] } | undefined;
  for (const look of last === 'light' ? (['dark', 'light'] as const) : (['light', 'dark'] as const)) {
    await page.evaluate((value) => localStorage.setItem('df-console-look', value), look);
    const drawer = await readNotice(page, file);
    await expect(page.locator('html')).toHaveClass(look === 'dark' ? /dark/ : /^((?!dark).)*$/);
    await expect(drawer).toContainText('(one per CVE)');
    out = { drawer, groups: await groupsOf(drawer) };
    await page.setViewportSize({ width: 1280, height: 1800 });
    await drawer
      .getByRole('region', { name: 'What the reader found' })
      .evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: `${OUT}/REAL-5-${when}-${look}.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  return out!;
}

test('scan-fix: a real fix closes one finding, and the Audit line names it', async ({ browser }) => {
  test.skip(!!AFTER, 'The re-scan run (DF_SCANFIX_AFTER) only reads the two answers.');
  test.setTimeout(60 * 60_000);
  const amit = await signedIn(browser, 'Amit');
  const kishore = await signedIn(browser, 'Kishore');
  const known = await auditIds(kishore, /servers? fixed and checked/);

  // The scan answer, alone: it reads as a notice (in LIVE the bridge reads it with the scan reader).
  // Milestone 5: read in light and dark first, and keep its groups: after the fix the servers no longer need it, so the answer cannot be read for "before" again.
  const { drawer, groups: before } = await readInBothLooks(amit, ANSWER, 'before', 'light');
  writeFileSync(`${OUT}/groups-before.json`, JSON.stringify(before));
  await expect(drawer).toContainText('2 servers need a fix');
  await shot(amit, '1-scan-read');

  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(amit, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
  const labels = await drawer
    .getByRole('checkbox')
    .evaluateAll((all) => all.map((box) => box.getAttribute('aria-label') ?? ''));
  const label = labels.find((l) => l.startsWith(`${PKG} → `));
  expect(label, `no group "${PKG}" in: ${labels.join(' | ')}`).toBeTruthy();
  // Only that group: every other box is unticked.
  for (const box of await drawer.getByRole('checkbox').all()) await box.uncheck();
  await drawer.getByRole('checkbox', { name: label! }).check();
  await drawer.getByRole('button', { name: /^Ask to fix 1 group/ }).click();
  await expect(note(amit, /^Asked\./)).toBeVisible({ timeout: 30_000 });
  await shot(amit, '2-asked-one-group');

  // A different person approves once, as the sample ops person asked.
  await approveNewest(kishore);
  // A critical or known-exploited group would answer "waiting for another manager" here: lab/scan-fix.sh refuses a CRITICAL package first.
  await expect(note(kishore, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
  await shot(kishore, '3-approved');

  const line = await auditLine(kishore, /servers? fixed and checked/, undefined, known);
  const text = await line.innerText();
  await line.getByRole('button').first().click();
  const proof = kishore.getByRole('dialog');
  await expect(field(proof, 'Proof')).toContainText('servers fixed and checked again.');
  const proofText = await proof.innerText();
  expect(`${text}\n${proofText}`, 'the Audit line or its proof names the package').toContain(PKG);
  await shot(kishore, '4-audit-line-proof');
  writeFileSync(
    `${OUT}/picked.txt`,
    `package: ${PKG}\ngroup: ${label}\naudit line: ${text.replace(/\s+/g, ' ')}\n\nproof:\n${proofText}\n`,
  );
});

test('scan-fix: a re-scan read on the Notice page shows that finding gone and the others the same, in light and dark', async ({
  browser,
}) => {
  test.skip(!AFTER, 'Set DF_SCANFIX_AFTER (the second scan answer) to run this (lab/scan-fix.sh does).');
  test.setTimeout(30 * 60_000);
  const amit = await signedIn(browser, 'Amit');
  const before = JSON.parse(readFileSync(`${OUT}/groups-before.json`, 'utf8')) as string[];
  const { groups: after } = await readInBothLooks(amit, AFTER, 'after', 'light');
  expect(before.length, 'the first scan shows fix groups').toBeGreaterThan(0);
  const fixed = before.filter((g) => g.startsWith(`${PKG} → `));
  const others = before.filter((g) => !g.startsWith(`${PKG} → `));
  expect(fixed, `the group of ${PKG} is in the first scan`).not.toHaveLength(0);
  expect(
    after.filter((g) => g.startsWith(`${PKG} → `)),
    `the group of ${PKG} is gone`,
  ).toEqual([]);
  expect(others.length, 'a package that was not fixed is in the first scan').toBeGreaterThan(0);
  for (const g of others) expect(after, `${g} stays`).toContain(g);
  writeFileSync(
    `${OUT}/picked-rescan.txt`,
    [
      `package fixed: ${PKG}`,
      `groups before (${before.length}): ${before.join(' | ')}`,
      `groups after (${after.length}): ${after.join(' | ')}`,
      `gone: ${fixed.join(' | ')}`,
      `not fixed, still there: ${others[0]}`,
      `unchanged: ${others.length} of ${others.length} other groups`,
      `new in after: ${after.filter((g) => !before.includes(g)).join(' | ') || 'none'}`,
      'Groups are compared inside the first 200 rows of a scan answer (its cap).',
      '',
    ].join('\n'),
  );
});
