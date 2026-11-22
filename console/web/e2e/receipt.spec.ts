// Goal L, milestone 2 (#569): the proof-receipt reader on the Audit page. MOCK: the pinned fixtures of docs/contracts/pf-receipt are the files.
// A person chooses a receipt file; the page reads it in the browser (nothing is stored, nothing is sent), shows what it says, says whether it is
// about the asset the person names, and says "context, not a call". A refused receipt shows its reason. Light and dark pictures are compared.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { as, expect, findings, shot, test } from './kit.ts';

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const DIR = join(import.meta.dirname, '../../../docs/contracts/pf-receipt/fixtures');
interface Fixture {
  name: string;
  receipt: unknown;
  asset?: Record<string, string>;
  expect: { parse: string; binding?: string; historical?: boolean };
}
const fixture = (prefix: string): Fixture => {
  const file = readdirSync(DIR).find((f) => f.startsWith(prefix));
  if (!file) throw new Error(`No fixture ${prefix}`);
  return JSON.parse(readFileSync(join(DIR, file), 'utf8')) as Fixture;
};

async function openReader(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/audit');
  await as(page, 'Ben Tan');
  await page.locator('[data-action="receipt-open"]').click();
  return page.getByRole('dialog');
}
async function choose(page: import('@playwright/test').Page, receipt: unknown, raw?: string) {
  await page.locator('[data-field="receipt-file"]').setInputFiles({
    name: 'receipt.json',
    mimeType: 'application/json',
    buffer: Buffer.from(raw ?? JSON.stringify(receipt)),
  });
}
async function name(page: import('@playwright/test').Page, asset: Record<string, string>) {
  const dialog = page.getByRole('dialog');
  const set = async (label: string, value?: string) =>
    value && (await dialog.getByLabel(label, { exact: true }).fill(value));
  await set('Account', asset.account);
  await set('Region', asset.region);
  await set('Server name', asset.name);
  await set('Package (optional)', asset.package);
  await set('Version (optional)', asset.version);
  await set('Image repository', asset.repository);
  await set('Image digest', asset.digest);
}

test('Receipt reader: each fixture binds, or does not, to the asset named; always "context, not a call"', async ({
  page,
}) => {
  const posts: string[] = [];
  page.on('request', (r) => r.method() !== 'GET' && posts.push(`${r.method()} ${r.url()}`));
  const dialog = await openReader(page);
  for (const [prefix, words] of [
    ['12-', 'This receipt is about this asset'],
    ['11-', 'This receipt is about a different target'],
    ['08-', 'This receipt is about a different target'],
    ['10-', 'This receipt is about a different target'],
    ['13-', 'Not enough to tell'],
    ['18-', 'This receipt is about this asset'],
  ] as const) {
    const f = fixture(prefix);
    await choose(page, f.receipt);
    await name(page, f.asset!);
    const verdict = dialog.locator('[data-part="receipt-verdict"]');
    await expect(verdict, f.name).toContainText(words);
    await expect(verdict, f.name).toContainText('Context, not a call.');
    await expect(verdict).not.toContainText(/Patch now|Plan it|Defer it|Approve it/);
    // A fresh file empties the fields, so the next case starts clean.
    for (const label of [
      'Account',
      'Region',
      'Server name',
      'Package (optional)',
      'Version (optional)',
      'Image repository',
      'Image digest',
    ])
      await dialog.getByLabel(label, { exact: true }).fill('');
  }
  expect(posts, 'the page sent nothing').toEqual([]);
});

test('Receipt reader: the same server name in another account does not bind; a fixed proof is history', async ({
  page,
}) => {
  const dialog = await openReader(page);
  const f = fixture('07-');
  await choose(page, f.receipt);
  await name(page, f.asset!);
  const verdict = dialog.locator('[data-part="receipt-verdict"]');
  await expect(verdict).toContainText('This receipt is about this asset');
  await expect(verdict).toContainText('history, not a current finding');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'receipt-bound-light');
  const light = sha(await page.screenshot());
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'receipt-bound-dark');
  expect(sha(await page.screenshot())).not.toBe(light);
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await dialog.getByLabel('Account', { exact: true }).fill('other-account');
  await expect(verdict).toContainText('different target');
  await expect(verdict).not.toContainText('history, not a current finding');
});

test('Receipt reader: unknown stays unknown, and a receipt without asset named says to name one', async ({
  page,
}) => {
  const dialog = await openReader(page);
  await choose(page, fixture('01-').receipt);
  await expect(dialog.locator('[data-part="receipt-says"]')).toContainText('Exploit chance (EPSS)Not given');
  await expect(dialog.locator('[data-part="receipt-verdict"]')).toContainText(
    'Name the asset you are looking at',
  );
  await choose(page, fixture('02-').receipt);
  await expect(dialog.locator('[data-part="receipt-says"]')).toContainText('Known exploited (KEV)Not given');
  await expect(dialog.locator('[data-part="receipt-says"]')).toContainText(
    'Exploit chance (EPSS)0.04 on 2026-11-19',
  );
});

test('Receipt reader: a receipt that cannot be read shows its reason and nothing else', async ({ page }) => {
  const dialog = await openReader(page);
  for (const [file, reason] of [
    ['14-', 'no target identity'],
    ['15-', 'sha256 digest'],
    ['16-', 'version'],
    ['21-', 'observation time'],
  ] as const) {
    await choose(page, fixture(file).receipt);
    const refused = dialog.locator('[data-part="receipt-refused"]');
    await expect(refused, file).toContainText('Receipt not read');
    await expect(refused, file).toContainText(reason);
    await expect(dialog.locator('[data-part="receipt-says"]')).toHaveCount(0);
    await expect(dialog.locator('[data-part="receipt-verdict"]')).toHaveCount(0);
  }
  await choose(page, null, '{"version": 1, "source"');
  await expect(dialog.locator('[data-part="receipt-refused"]')).toContainText('may be cut');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'receipt-refused-light');
});

test('Receipt reader: the file is forgotten when the panel closes', async ({ page }) => {
  const dialog = await openReader(page);
  await choose(page, fixture('12-').receipt);
  await expect(dialog.locator('[data-part="receipt-says"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('[data-action="receipt-open"]').click();
  await expect(page.getByRole('dialog').locator('[data-part="receipt-says"]')).toHaveCount(0);
});

test('Receipt reader: a read that finishes after the panel closed does not bring the file back', async ({
  page,
}) => {
  const dialog = await openReader(page);
  // Slow the read: the page waits for the file's text, so a close can come first.
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = function (this: File) {
      return new Promise((done) => setTimeout(() => done(read.call(this)), 600));
    };
  });
  await choose(page, fixture('12-').receipt);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  await page.locator('[data-action="receipt-open"]').click();
  await expect(page.getByRole('dialog').locator('[data-part="receipt-says"]')).toHaveCount(0);
  void dialog;
});

test('Receipt reader: a form that names both a server and an image is refused, not read as one of them', async ({
  page,
}) => {
  const dialog = await openReader(page);
  const f = fixture('12-');
  await choose(page, f.receipt);
  await name(page, f.asset!);
  await dialog.getByLabel('Package (optional)', { exact: true }).fill('openssl');
  const verdict = dialog.locator('[data-part="receipt-verdict"]');
  await expect(verdict).toContainText('Name a server or an image, not both.');
  await expect(verdict).not.toContainText('about this asset');
});

test('Receipt reader: choosing another file removes the old receipt while the new one is read', async ({
  page,
}) => {
  const dialog = await openReader(page);
  await choose(page, fixture('12-').receipt);
  await expect(dialog.locator('[data-part="receipt-says"]')).toBeVisible();
  await page.evaluate(() => {
    File.prototype.text = () => new Promise(() => undefined);
  });
  await choose(page, fixture('11-').receipt);
  await expect(dialog.locator('[data-part="receipt-says"]')).toHaveCount(0);
  await expect(dialog.locator('[data-part="receipt-verdict"]')).toHaveCount(0);
});
