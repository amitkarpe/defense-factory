// Goal D, milestone 4 (#172): one page reads two real accounts. lab/two-accounts.sh starts the main lab's console with DF_TARGETS="lab=main,amit=amit"
// after the same fix was made in each account's own console (lab/scan-fix.sh), then runs this file twice (DF_TWOACC_PHASE):
//   read  both cards are checked and show the fixed Audit line; light and dark pictures; negative cases (a) an unknown target, (b) a command for `amit` (refused in the main console).
//   down  the script stopped the amit console: its card says Not checked and the lab card stays checked; negative case (c).
// Runs only from there: DF_E2E_LAB=1, DF_TWOACC=1, DF_TWOACC_OUT (the evidence folder) and DF_TWOACC_PHASE.
import { appendFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { LAB, SERVER, signedIn } from './kit.ts';

const OUT = process.env.DF_TWOACC_OUT ?? '';
const PHASE = process.env.DF_TWOACC_PHASE ?? '';

test.skip(
  !LAB || !process.env.DF_TWOACC || !OUT || !PHASE,
  'Set DF_E2E_LAB=1, DF_TWOACC=1, DF_TWOACC_OUT and DF_TWOACC_PHASE=read|down to run this (lab/two-accounts.sh does).',
);

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const record = (line: string): void => appendFileSync(`${OUT}/negative-cases.txt`, `${line}\n`);
const POST = { 'content-type': 'application/json', 'x-df-console': 'page' };

/** A check (rule-check) asked for one target, as a signed-in person. */
const ask = (page: Page, target: string, key: string) =>
  page.request.post(`${SERVER}/v1/operations/commands/rule-check`, {
    headers: { ...POST, 'idempotency-key': key },
    data: { input: {}, target },
  });

test('two accounts: both cards are checked and fixed, light and dark; an unknown target and a command for amit are refused', async ({
  browser,
}) => {
  test.skip(PHASE !== 'read', 'Phase "read" only.');
  test.setTimeout(10 * 60_000);
  const page = await signedIn(browser, 'Amit');
  for (const look of ['light', 'dark'] as const) {
    await page.evaluate((value) => localStorage.setItem('df-console-look', value), look);
    await page.goto('/accounts');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accounts');
    for (const name of ['lab', 'amit']) {
      const c = card(page, name);
      // Checked: counts show (a Not checked account shows none). Fixed: the account's own Audit line of the fix: the approval of the group
      // (package → version on N servers) in that account's own log. The card lists who, what and when; the outcome text lives in each account's console.
      await expect(c).toContainText(/\d+ fail · \d+ pass/);
      await expect(c).not.toContainText('Not checked');
      await expect(c.getByRole('list', { name: `Audit lines of ${name}` })).toContainText(
        /approval by .+: \S+ → \S+ on \d+ servers?/,
      );
    }
    await page.setViewportSize({ width: 1280, height: 1100 });
    await page.screenshot({ path: `${OUT}/REAL-D-accounts-${look}.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  const nope = await ask(page, 'nope', 'two-accounts-nope-000000');
  record(`(a) a command with target "nope": HTTP ${nope.status()} ${(await nope.text()).slice(0, 200)}`);
  expect(nope.status()).toBe(400);

  // Every command to a second bridge goes through the kernel's one `post`, which refuses it (a check and a change alike; the unit tests cover both).
  // The check `rule-check` is the safe one to send here: a real change would wait for an approval before it reached `post`. The refusal is the command's result, or the answer itself.
  const amit = await ask(page, 'amit', 'two-accounts-amit-00000');
  const body = await amit.text();
  record(
    `(b) a command (the check rule-check) for target "amit" from the main console is refused, a change would be refused the same way: HTTP ${amit.status()} ${body.slice(0, 300)}`,
  );
  expect(amit.status() === 409 || amit.status() === 200, `unexpected HTTP ${amit.status()}`).toBe(true);
  expect(body).toContain('its own console');
});

test('two accounts: with the amit console stopped, the amit card says Not checked and the lab card stays checked', async ({
  browser,
}) => {
  test.skip(PHASE !== 'down', 'Phase "down" only.');
  test.setTimeout(10 * 60_000);
  const page = await signedIn(browser, 'Amit');
  await page.goto('/accounts');
  const amit = card(page, 'amit');
  await expect(amit.getByText('Not checked', { exact: true })).toBeVisible();
  await expect(amit).not.toContainText('fail ·');
  const lab = card(page, 'lab');
  await expect(lab).toContainText(/\d+ fail · \d+ pass/);
  await expect(lab).not.toContainText('Not checked');
  await page.screenshot({ path: `${OUT}/REAL-D-accounts-amit-stopped.png`, fullPage: true });
  record(
    '(c) the amit console stopped: the amit card says Not checked (no count), the lab card stays checked',
  );
});
