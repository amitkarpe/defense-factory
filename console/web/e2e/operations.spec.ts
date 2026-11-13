// The Operations pages (docs/foundation/M4.md), on the mock server: the old cards' sample, read only.
// The equality with the old cards is proven on the server, in operations.test.ts.
import { expect, findings, shot, test } from './kit.ts';

for (const look of ['light', 'dark'] as const) {
  test(`Patching: tiles, servers and missing patches, ${look}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme: look });
    await page.goto('/patching');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Patching');
    const nav = page.getByRole('navigation', { name: 'Console' });
    await expect(nav.getByText('Operations', { exact: true })).toBeVisible();
    await expect(page.getByText('Servers behind')).toBeVisible();
    await expect(page.getByText('2 of 2')).toBeVisible();
    const servers = page.getByRole('region', { name: 'Servers' });
    await expect(servers.getByText('10 patches missing · 6 security')).toBeVisible();
    const missing = page.getByRole('region', { name: 'Missing patches' });
    await expect(missing.getByText('sample-openssl 3.0.9-1')).toBeVisible();
    // Read only: no button changes anything on this page.
    await expect(page.getByRole('main').getByRole('button', { name: /scan|install|approve/i })).toHaveCount(
      0,
    );
    expect(await findings(page)).toEqual([]);
    await shot(page, `patching-${look}`);
  });
}

test('Images: the servers, what Approve would do, and no image yet in the sample', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/images');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Images');
  await expect(page.getByText('Newest image', { exact: true })).toBeVisible();
  const servers = page.getByRole('region', { name: 'Servers' });
  await expect(servers.getByText('Base image', { exact: true })).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Lab images' })).toContainText('No image yet.');
  await expect(page.getByRole('main').getByRole('button', { name: /make|replace|roll|delete/i })).toHaveCount(
    0,
  );
  expect(await findings(page)).toEqual([]);
  await shot(page, 'images-light');
});

test('Rules: the sample after its check, with fixes on offer and the rest of the account', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/rules');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rules');
  await expect(page.getByText('Failed findings', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'A person looks' })).toContainText(
    'EBS volumes are encrypted',
  );
  await expect(
    page.getByRole('region', { name: 'Fixes on offer' }).getByRole('listitem').first(),
  ).toBeVisible();
  await expect(page.getByRole('main').getByRole('button', { name: /check|fix|approve/i })).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'rules-light');
});

test('a page reads its card again while work runs on the old page, and stops when it is done', async ({
  page,
}) => {
  let reads = 0;
  await page.route('**/v1/operations/images', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as object;
    reads += 1;
    await route.fulfill({
      response,
      json: reads === 1 ? { ...body, job: { id: 'j-1', kind: 'make' } } : body,
    });
  });
  await page.goto('/images');
  const banner = page.getByText('Work is running on the old page.');
  await expect(banner).toBeVisible();
  await expect(banner).toBeHidden({ timeout: 8000 });
  await page.waitForTimeout(6000);
  expect(reads).toBe(2);
});

test('a read that fails while work runs shows the error, then reads again and follows the work to its end', async ({
  page,
}) => {
  let reads = 0;
  await page.route('**/v1/operations/rules', async (route) => {
    reads += 1;
    if (reads === 2)
      return route.fulfill({ status: 503, json: { error: 'The bridge on this Mac does not answer.' } });
    const response = await route.fetch();
    const body = (await response.json()) as object;
    await route.fulfill({ response, json: reads === 1 ? { ...body, job: { id: 'j-1' } } : body });
  });
  await page.goto('/rules');
  await expect(page.getByText('Work is running on the old page.')).toBeVisible();
  await expect(page.getByText('Rules could not be read')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Failed findings', { exact: true })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Work is running on the old page.')).toBeHidden();
  await page.waitForTimeout(6000);
  expect(reads).toBe(3);
});

test('Costs: the sample after its check, this project’s leftovers and the list for the owner', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/costs');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Costs');
  await expect(page.getByText('Unused, a month', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: "This project's leftovers" })).toContainText(
    'sample-lab-disk',
  );
  await expect(page.getByRole('region', { name: 'Other work: a list for the owner' })).toContainText(
    'sample-other-disk',
  );
  await expect(
    page.getByRole('main').getByRole('button', { name: /check|tidy|approve|delete/i }),
  ).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'costs-light');
});

test('Containers: the images of the sample after its check, and what a rebuild would do', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/containers');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Containers');
  const images = page.getByRole('region', { name: 'Images' });
  await expect(images.getByText('34 known vulnerabilities · 2 critical')).toBeVisible();
  await expect(images.getByText('Trivy found none: one source')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What a rebuild would do' })).toContainText('sample-a-old →');
  await expect(page.getByRole('main').getByRole('button', { name: /check|rebuild|approve/i })).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'containers-light');
});

test('Functions: the old runtime, the vulnerable library, and what a fix would do', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/functions');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Functions');
  const fns = page.getByRole('region', { name: 'Functions' });
  await expect(fns.getByText('Old runtime', { exact: true })).toBeVisible();
  await expect(fns.getByText('1 vulnerable library')).toBeVisible();
  await expect(page.getByRole('region', { name: 'What a fix would do' })).toContainText(
    'python3.8 → python3.13',
  );
  await expect(page.getByRole('main').getByRole('button', { name: /check|fix|approve/i })).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'functions-light');
});
