// A row that is already safe names its source, on the console (Goal 41, M2): the checks of the old page's
// app/e2e/lab-source.spec.ts. On patched lab servers where the scanner is silent, a row is "already safe" only with a
// fixed version from a source the notice cannot write. The notice drawer must say which source, and an Amazon Linux
// advisory is a link to Amazon's own page. Reads only; nothing is approved. Run before the main fix (or the row is
// "handled before"), with a fresh second source:
//   DF_E2E_SOURCE=alas DF_E2E_FILE=../lab/scenarios/alas-curl-notice.csv (lab/e2e.sh sets both: the notice comes from
//   DF_E2E_SOURCE_FILE, so the main fix's DF_E2E_FILE is not touched)
import { expect, test } from '@playwright/test';
import { fromLab, LAB, readNotice, SHOTS, signedIn } from './kit.ts';

const source = process.env.DF_E2E_SOURCE ?? '';
const file = process.env.DF_E2E_FILE ? fromLab(process.env.DF_E2E_FILE) : '';
/** What a second source says, in the words the bridge gives it (app/src/core/inspector.ts, alas.ts). */
const LINE: Record<string, RegExp> = {
  inspector: /Amazon Inspector's closed finding for this CVE fixed in \S+, installed \S+\.$/,
  alas: /ALAS2023-\d{4}-\d+ \(Amazon\) fixed in \S+, installed \S+, feed from \d+ \w+ \d{4}\.$/,
};

test.skip(
  !LAB || !LINE[source] || !file,
  'Set DF_E2E_LAB=1, DF_E2E_SOURCE=inspector|alas and DF_E2E_FILE to run against the lab.',
);

test(`lab: a row closed by ${source} says its source in the notice drawer`, async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const ben = await signedIn(browser, 'Ben Tan');
  await ben.goto('/');
  await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();

  const drawer = await readNotice(ben, file);
  const lines = drawer.locator('[data-part="safe-source"]');
  await expect(lines.first()).toBeVisible({ timeout: 120_000 });
  for (const text of await lines.allTextContents()) {
    expect(text.replace(/^CVE-[\d-]+: /, '')).toMatch(LINE[source]);
  }
  // An Amazon Linux advisory is a link to Amazon's own page, built from the id alone.
  if (source === 'alas') {
    await expect(drawer.getByRole('link', { name: /^ALAS2023-/ }).first()).toHaveAttribute(
      'href',
      /^https:\/\/alas\.aws\.amazon\.com\/AL2023\/ALAS2023-\d{4}-\d+\.html$/,
    );
  }
  await ben.screenshot({ path: `${SHOTS}/c-source-${source}.png`, fullPage: true });
});
