// A real person saves the Audit grid, comes back, uses it, and deletes only the saved view.
import { expect, findings, loaded, open, personFor, row, selection, shot, test, tickFilter } from './kit.ts';

test('saved views: filters, comma names, sort and columns survive reload; use and delete in both themes', async ({
  page,
  request,
}) => {
  const person = await personFor(request, 'views.save');
  await page.addInitScript((name) => sessionStorage.setItem('df-console-person', name), person);
  await open(page, '/audit');
  await tickFilter(page, 'kind', 'patch-scan');
  await tickFilter(page, 'who', 'Defense Factory, by itself');
  await page.getByRole('columnheader', { name: /Time/ }).getByRole('button').click();
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Who', exact: true }).click();
  // #234: the column that opens the detail cannot be hidden.
  const what = page.getByRole('menuitemcheckbox', { name: /^What/ });
  await expect(what).toHaveAttribute('aria-checked', 'true');
  await expect(what).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await loaded(page, 5000);
  await row(page, 0).getByRole('checkbox').check();
  const query = new URL(page.url()).search;
  await page.getByRole('button', { name: 'Save view', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Save this grid view' });
  await drawer.getByRole('textbox', { name: 'View name' }).fill('Factory patch scans');
  expect(await findings(page)).toEqual([]);
  // #237: the primary button keeps AA colours with the pointer on it, not only at rest.
  await drawer.getByRole('button', { name: 'Save view', exact: true }).hover();
  expect(await findings(page)).toEqual([]);
  await shot(page, 'views-save-light');
  await drawer.getByRole('button', { name: 'Save view', exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Saved views: Factory patch scans', exact: true }),
  ).toBeVisible();
  await page.goto('/audit');
  await loaded(page, 5000);
  await page.getByRole('button', { name: 'Saved views', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Factory patch scans', exact: true }).click();
  await loaded(page, 5000);
  expect(new URL(page.url()).search).toBe(query);
  await expect(page.getByRole('columnheader', { name: 'Who', exact: true })).toHaveCount(0);
  await expect(selection(page)).toContainText('No line selected');
  await page.reload();
  await loaded(page, 5000);
  await expect(page.getByRole('button', { name: 'Delete view', exact: true })).toBeVisible();
  await shot(page, 'views-use-light');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  expect(await findings(page)).toEqual([]);
  await shot(page, 'views-use-dark');
  // #237: and in the dark look, on the same primary button under the pointer.
  await page.getByRole('button', { name: 'Save view', exact: true }).click();
  const again = page.getByRole('dialog', { name: 'Save this grid view' });
  await again.getByRole('textbox', { name: 'View name' }).fill('Dark check');
  await again.getByRole('button', { name: 'Save view', exact: true }).hover();
  expect(await findings(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Delete view', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete view', exact: true })).toHaveCount(0);
  expect(new URL(page.url()).search).toBe(query);
  await page.getByRole('button', { name: 'Saved views', exact: true }).click();
  await expect(page.getByText('No saved views yet. Set a filter, then save this view.')).toBeVisible();
});

test('saved views: a reader has no save/delete and a failed read has a retry', async ({ page }) => {
  let broken = true;
  await page.route('**/v1/views/items?**', (route) =>
    broken ? route.fulfill({ status: 503, json: { error: 'Views are unavailable.' } }) : route.continue(),
  );
  await open(page, '/audit');
  await expect(page.getByRole('button', { name: 'Save view', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete view', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry views' })).toBeVisible();
  broken = false;
  await page.getByRole('button', { name: 'Retry views' }).click();
  await expect(page.getByRole('button', { name: 'Retry views' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Saved views', exact: true }).click();
  await expect(page.getByText('No saved views yet. Set a filter, then save this view.')).toBeVisible();
});

test('saved views: with only the Time column in the address, Time can still be hidden (#241)', async ({
  page,
}) => {
  await open(page, '/audit?columns=at');
  await expect(page.getByRole('columnheader', { name: /Time/ })).toBeVisible();
  await page.getByRole('button', { name: 'Columns', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Time', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('columnheader', { name: /Time/ })).toBeHidden();
  await expect(page.getByRole('columnheader', { name: /What/ })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('columns')).toBe('what');
});
