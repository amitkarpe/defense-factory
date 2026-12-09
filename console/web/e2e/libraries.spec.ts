// Goal Z (#616): "Libraries inside apps" on a missing patch. MOCK (the console's own sample: two sample servers, one read with one invented
// library, one cut). The page names only the row's own servers and its CVE numbers, shows the library with its file, says "Not read" for the
// server whose answer was cut, and always says which folders and kinds of library are not seen. Nothing changes.
import { as, expect, test } from './kit.ts';

test('Libraries inside apps: found with its file, not read, and the limits', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('/patching');
  await as(page, 'Ben Tan');
  const row = page.getByRole('listitem').filter({ hasText: 'sample-openssl' });
  await row.getByRole('button', { name: /^Explain sample-openssl/ }).click();
  const block = page.getByRole('dialog').locator('[data-part="libraries"]');
  await expect(block).toContainText('one read-only command each');
  const asked = page.waitForRequest((r) => r.url().includes('/v1/operations/libraries'));
  await block.locator('[data-action="libraries-read"]').click();
  const url = new URL((await asked).url());
  expect(url.searchParams.getAll('server')).toEqual(['sample-server-a', 'sample-server-b']);
  expect(url.searchParams.getAll('cve').length).toBeGreaterThan(0);
  await expect(block).toContainText(
    /sample-server-a: sample-lib 1\.0\.0 \(npm\) in \/opt\/sample-app\/package-lock\.json: CVE-\d{4}-\d+ \(fixed in 1\.0\.2\)/,
  );
  await expect(block).toContainText('sample-server-b: Not read:');
  await expect(block).toContainText(
    'Libraries built into a program, jars inside jars and folders that are not listed are not seen.',
  );
  await expect(block).not.toContainText(/\b(is|are) (reachable|exploitable|safe)\b|\bsafe\b/);
});
