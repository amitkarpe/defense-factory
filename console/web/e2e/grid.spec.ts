// The grid contract (docs/foundation/M1.md, section 5.3): G1 to G9 and G12 to G14, on 12,000 mock lines.
// The page is a production build. The server is the real console server in MOCK, with the test module.
import type { Route } from '@playwright/test';
import {
  CHANGED,
  edit,
  expect,
  exported,
  LIST,
  list,
  loaded,
  note,
  open,
  otherKind,
  row,
  scrollTo,
  selection,
  SERVER,
  test,
  tickFilter,
  total,
  view,
} from './kit.ts';

const LIMIT_MS = 1500;
const number = (n: number): string => n.toLocaleString('en-SG');
/** A page of rows, not the question for the revision (limit=1) and not the facets. */
const isPage = (url: URL): boolean =>
  url.pathname === '/v1/lines/entries' && url.searchParams.get('limit') !== '1';
/** The same numbers in every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 1103515245 + 12345) % 2147483648) / 2147483648;
}

test('G1: a stop at each page border, 20 positions, each from a cold cache', async ({ page }) => {
  const times: number[] = [];
  for (let border = 1; border <= 20; border += 1) {
    await open(page);
    await scrollTo(page, border * 200, 'middle');
    times.push(await loaded(page, LIMIT_MS));
    const { rows } = await view(page);
    // The view lies on both pages: half above the border, half below it.
    expect(rows[0].index, `border ${border}`).toBeLessThan(border * 200);
    expect(rows.at(-1)!.index, `border ${border}`).toBeGreaterThan(border * 200);
  }
  expect(times).toHaveLength(20);
  console.log(`G1: 20 of 20 loaded. Slowest ${Math.max(...times)} ms.`);
});

test('G2: 100 seeded random jumps', async ({ page }) => {
  await open(page);
  const random = seeded(214);
  const times: number[] = [];
  for (let jump = 0; jump < 100; jump += 1) {
    const target = Math.floor(random() * 11_980);
    await scrollTo(page, target);
    times.push(await loaded(page, LIMIT_MS));
    expect((await view(page)).rows[0].index, `jump ${jump}`).toBe(target);
  }
  console.log(`G2: 100 of 100 loaded. Slowest ${Math.max(...times)} ms.`);
});

test('G3: a jump while a page is still loading', async ({ page }) => {
  await open(page);
  // Every page of rows takes 400 ms from now on.
  await page.route(`${LIST}?*`, async (route) => {
    if (isPage(new URL(route.request().url()))) await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  for (const [first, second] of [
    [3000, 9000],
    [5100, 5300],
    [700, 11_900],
  ]) {
    const asked = page.waitForRequest((request) => isPage(new URL(request.url())));
    await scrollTo(page, first);
    await asked; // the first page is on its way
    await scrollTo(page, second);
    await loaded(page, 5000);
    // The late answer of the first jump arrives now. The view stays whole.
    await page.waitForTimeout(600);
    const now = await view(page);
    expect(now.rows[0].index).toBe(second);
    expect(now.full).toBe(true);
    expect(now.rows.filter((r) => r.state !== 'ready')).toEqual([]);
  }
});

test('G4: the filter changes while pages are loading', async ({ page, request }) => {
  await open(page);
  const wanted = (await list(request, '?kind=export&limit=1')).total;
  // Pages of the list without a filter are held back until the test lets them go.
  const held: Route[] = [];
  await page.route(`${LIST}?*`, async (route) => {
    const url = new URL(route.request().url());
    if (isPage(url) && !url.searchParams.has('kind')) held.push(route);
    else await route.continue();
  });
  await scrollTo(page, 5000);
  await expect.poll(() => held.length).toBeGreaterThan(0);
  expect((await view(page)).rows.every((r) => r.state === 'loading')).toBe(true);

  await tickFilter(page, 'kind', 'export');
  await loaded(page, 5000);
  await expect(total(page)).toHaveText(`${number(wanted)} lines`);
  expect((await view(page)).rows.map((r) => r.kind)).toEqual(expect.arrayContaining(['export']));
  expect((await view(page)).rows.every((r) => r.kind === 'export')).toBe(true);

  // The old pages arrive now, late. Nothing of them is shown.
  for (const route of held) await route.continue();
  await page.waitForTimeout(700);
  const after = await view(page);
  expect(after.rows.every((r) => r.kind === 'export' && r.state === 'ready')).toBe(true);
  await expect(total(page)).toHaveText(`${number(wanted)} lines`);
});

test('G5: one page request fails', async ({ page }) => {
  await open(page);
  let failed = 0;
  await page.route(`${LIST}?*`, async (route) => {
    const url = new URL(route.request().url());
    if (isPage(url) && url.searchParams.get('offset') === '200' && failed === 0) {
      failed += 1;
      await route.fulfill({ status: 500, json: { error: 'The server could not answer.' } });
    } else await route.continue();
  });
  await scrollTo(page, 200, 'middle');
  await expect(row(page, 200)).toContainText('Could not load rows 201 to 400');
  const broken = await view(page);
  // The rows of the page before stay, and they are loaded.
  expect(broken.rows.filter((r) => r.index < 200).every((r) => r.state === 'ready')).toBe(true);
  expect(broken.rows.filter((r) => r.index >= 200).every((r) => r.state === 'failed')).toBe(true);
  expect(broken.rows.some((r) => r.index < 200)).toBe(true);

  await row(page, 200).getByRole('button', { name: 'Retry' }).click();
  await loaded(page, LIMIT_MS);
  expect(failed).toBe(1);
});

test('G6: the server stops', async ({ page }) => {
  await open(page);
  const before = await view(page);
  await page.route(`${SERVER}/**`, (route) => route.abort('connectionrefused'));
  await page.getByRole('button', { name: 'Look for changes' }).click();

  const banner = page.getByRole('alert').filter({ hasText: 'The console server does not answer.' });
  await expect(banner).toContainText(/Last contact at \d\d:\d\d:\d\d\./);
  await expect(page.getByText('Old data', { exact: true })).toBeVisible();
  // What was shown stays: no empty table. (The banner takes the room of one row.)
  const still = await view(page);
  expect(still.rows.length).toBeGreaterThan(before.rows.length - 3);
  expect(still.rows).toEqual(before.rows.slice(0, still.rows.length));
  // Rows that were never loaded say that they could not be loaded. They are not blank.
  await scrollTo(page, 6000);
  await expect(row(page, 6000)).toContainText('Could not load rows 6,001 to 6,200');

  // The server is back: the banner goes, and the rows load without a click on Retry.
  await page.unroute(`${SERVER}/**`);
  await page.getByRole('button', { name: 'Look for changes' }).click();
  await expect(banner).toBeHidden();
  await loaded(page, 5000);
  await expect(page.getByText('Old data', { exact: true })).toBeHidden();
});

test('G7: the source changes while the grid is open, and again while old pages are on their way', async ({
  page,
  request,
}) => {
  await open(page);
  // "All matching" is selected. It belongs to the revision on screen.
  await page.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(selection(page)).toContainText('12,000 of 12,000 lines selected');

  // `hold`: a page is read from the server now, and its answer reaches the grid only when the test says so.
  let hold = true;
  const late: (() => Promise<void>)[] = [];
  await page.route(`${LIST}?*`, async (route) => {
    if (!hold || !isPage(new URL(route.request().url()))) return route.continue();
    const response = await route.fetch();
    late.push(() => route.fulfill({ response }));
  });
  const release = async () => {
    for (const send of late.splice(0)) await send();
    await page.waitForTimeout(500);
  };
  /** The grid's rows in view are the server's rows of now, line for line. */
  const sameAsServer = async () => {
    const shown = (await view(page)).rows;
    expect(shown.every((r) => r.state === 'ready')).toBe(true);
    const now = await list(request, `?offset=${shown[0].index}&limit=${shown.length}`);
    expect(shown.map((r) => [r.id, r.kind])).toEqual(now.data.map((l) => [l.id, l.kind]));
  };

  for (const [round, target] of [
    ['first', 6000],
    ['second', 9000],
  ] as const) {
    // Pages of the revision on screen are on their way (held).
    hold = true;
    await scrollTo(page, target);
    await expect.poll(() => late.length, { message: `${round}: pages on their way` }).toBeGreaterThan(0);
    // The source changes: a line in view gets another kind.
    const [line] = (await list(request, `?offset=${target + 3}&limit=1`)).data;
    await edit(request, line.id, otherKind(line.kind));
    // The grid learns it, drops its cache and reads the pages in view again.
    hold = false;
    await page.getByRole('button', { name: 'Look for changes' }).click();
    await loaded(page, 5000);
    await expect(note(page, 'Updated.')).toBeVisible();
    await expect(row(page, target + 3)).toHaveAttribute('data-row', line.id);
    await expect(row(page, target + 3).locator('[aria-colindex="4"]')).toHaveText(otherKind(line.kind));
    await sameAsServer();
    // The old answers arrive now. They are thrown away: the rows stay those of the new revision.
    await release();
    await expect(row(page, target + 3).locator('[aria-colindex="4"]')).toHaveText(otherKind(line.kind));
    await sameAsServer();

    if (round === 'first') {
      // The selection of "all matching" is dropped, with the message.
      await expect(note(page, CHANGED)).toBeVisible();
      await expect(selection(page)).toContainText('No line selected');
    }
  }

  // A new "all matching", made on the rows of the new revision, stays, and the export has every line.
  // (Only a selection that is older than a change is dropped.)
  await page.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(selection(page)).toContainText('12,000 of 12,000 lines selected');
  await page.getByRole('button', { name: 'Look for changes' }).click();
  await page.waitForTimeout(500);
  await expect(selection(page)).toContainText('12,000 of 12,000 lines selected');
  expect((await exported(page)).lines).toHaveLength(12_000);
});

test('G7: a grid that nobody touches learns of a change by itself', async ({ page, request }) => {
  await open(page);
  const [line] = (await list(request, '?offset=3&limit=1')).data;
  await edit(request, line.id, otherKind(line.kind));
  // No click and no scroll: an open grid asks for the revision every five seconds.
  await expect(note(page, 'Updated.')).toBeVisible({ timeout: 12_000 });
  await loaded(page, 5000);
  await expect(row(page, 3)).toHaveAttribute('data-row', line.id);
  await expect(row(page, 3).locator('[aria-colindex="4"]')).toHaveText(otherKind(line.kind));
});

test('G7: an open detail follows the source, so a word that fills in later shows without a click', async ({
  page,
  request,
}) => {
  await open(page);
  const [line] = (await list(request, '?offset=3&limit=1')).data;
  await row(page, 3).getByRole('button').click();
  const detail = page.getByRole('dialog');
  const value = (label: string) =>
    detail.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');
  await expect(value('Kind')).toHaveText(line.kind);
  // The line changes while its detail is open (a fix's scanner check, minutes later): no click and no close.
  await edit(request, line.id, otherKind(line.kind));
  await expect(value('Kind')).toHaveText(otherKind(line.kind), { timeout: 12_000 });
  await expect(value('Changes')).toHaveText(String(line.rev));
  await expect(detail).toBeVisible();
});

test('G8: three rows on three pages stay selected through a sort', async ({ page }) => {
  await open(page);
  const ids: string[] = [];
  for (const index of [10, 450, 900]) {
    await scrollTo(page, index);
    await loaded(page);
    await row(page, index).getByRole('checkbox').check();
    ids.push((await row(page, index).getAttribute('data-row'))!);
  }
  await expect(selection(page)).toContainText('3 lines selected');

  await page.getByRole('columnheader', { name: 'Who' }).getByRole('button').click();
  await loaded(page, 5000);
  await expect(page).toHaveURL(/sort=who&order=asc/);
  await scrollTo(page, 7000);
  await loaded(page);
  await expect(selection(page)).toContainText('3 lines selected');

  // Back to the first order: the same three rows are ticked, and no other.
  await page.getByRole('columnheader', { name: 'Time' }).getByRole('button').click();
  await loaded(page, 5000);
  for (const [at, index] of [10, 450, 900].entries()) {
    await scrollTo(page, index);
    await loaded(page);
    await expect(row(page, index)).toHaveAttribute('data-row', ids[at]);
    const selected = (await view(page)).rows.filter((r) => r.selected);
    expect(selected.map((r) => r.id)).toEqual([ids[at]]);
  }
  // And the server gets the same three ids.
  const file = await exported(page);
  expect(file.lines.map((l) => l.id).sort()).toEqual([...ids].sort());
});

test('G9: select all matching, untick two, export', async ({ page, request }) => {
  await open(page);
  await tickFilter(page, 'kind', 'export');
  await loaded(page, 5000);
  const n = (await list(request, '?kind=export&limit=1')).total;
  await page.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(selection(page)).toContainText(`${number(n)} of ${number(n)} lines selected`);

  const unticked: string[] = [];
  for (const index of [4, 430]) {
    await scrollTo(page, index);
    await loaded(page);
    await row(page, index).getByRole('checkbox').uncheck();
    unticked.push((await row(page, index).getAttribute('data-row'))!);
  }
  // The count on screen, before the export.
  await expect(selection(page)).toContainText(`${number(n - 2)} of ${number(n)} lines selected`);

  const file = await exported(page);
  expect(file.lines).toHaveLength(n - 2);
  expect(file.lines.every((l) => l.kind === 'export')).toBe(true);
  expect(file.lines.some((l) => unticked.includes(l.id))).toBe(false);
  await expect(note(page, `Exported ${number(n - 2)} lines.`)).toBeVisible();

  // Another filter starts with nothing selected: a line that is not on screen is never part of an action.
  await page.getByRole('button', { name: 'Clear the filter' }).click();
  await loaded(page, 5000);
  await expect(selection(page)).toContainText('No line selected');

  // A selection does not come back with its old question: select a line, search, then clear the search.
  await row(page, 1).getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  await page.getByRole('searchbox').fill('srv-1');
  await expect(page).toHaveURL(/q=srv-1/);
  await loaded(page, 5000);
  await expect(selection(page)).toContainText('No line selected');
  await page.getByRole('searchbox').fill('');
  await expect(page).not.toHaveURL(/q=/);
  await loaded(page, 5000);
  await expect(selection(page)).toContainText('No line selected');
  await expect(row(page, 1)).toHaveAttribute('aria-selected', 'false');
});

test('G12: an empty list and a filter with no match say two different things', async ({ page }) => {
  await page.goto('/none');
  const empty = page.getByRole('status').filter({ hasText: 'No lines yet' });
  await expect(empty).toContainText('A line shows here when the first one is written.');
  await expect(total(page)).toHaveText('0 lines');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear the filter' })).toHaveCount(0);

  await page.goto('/lines?q=no-such-line-anywhere');
  const nothing = page.getByRole('status').filter({ hasText: 'No line matches' });
  await expect(nothing).toContainText('Nothing matches this search and these filters.');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('No lines yet')).toHaveCount(0);
  // The way out is one click.
  await nothing.getByRole('button', { name: 'Clear the filter' }).click();
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('12,000 lines');
});

test('G14: ?open= names a line past the first 200 rows: the page says so, and opens nothing', async ({
  page,
}) => {
  // Only the first 200 rows are looked through. A deep link is not fetched by name (Codex P2 on #441).
  await open(page, '/lines?open=line-05000');
  await expect(page.locator('[data-part="open-missing"]')).toContainText('line-05000');
  await expect(page.locator('[data-part="open-missing"]')).toContainText('in the first 200 rows');
  await expect(page.locator('[data-part="explain"]')).toHaveCount(0);
});

test('G13: the same count and other lines: the export is refused', async ({ page, request }) => {
  await open(page);
  await tickFilter(page, 'kind', 'export');
  await loaded(page, 5000);
  const before = await list(request, '?kind=export&limit=1');
  await page.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(selection(page)).toContainText(
    `${number(before.total)} of ${number(before.total)} lines selected`,
  );

  // The page does not learn of the change by itself in this test: its question for the revision is held.
  const held: Route[] = [];
  await page.route(`${LIST}?*`, async (route) => {
    if (new URL(route.request().url()).searchParams.get('limit') === '1') held.push(route);
    else await route.continue();
  });
  // One line leaves the match, and another one enters it. The count is the same.
  const [leaves] = before.data;
  const [enters] = (await list(request, '?kind=scan&limit=1')).data;
  await edit(request, leaves.id, 'scan');
  await edit(request, enters.id, 'export');
  const after = await list(request, '?kind=export&limit=1');
  expect(after.total).toBe(before.total);
  expect(after.rev).not.toBe(before.rev);

  let saved = 0;
  page.on('download', () => (saved += 1));
  await page.locator('[data-action="export"]').click();
  await expect(note(page, CHANGED)).toBeVisible();
  await expect(note(page, CHANGED)).toHaveAttribute('data-tone', 'danger');
  await page.waitForTimeout(500);
  expect(saved, 'nothing is exported').toBe(0);

  // The grid looks again, and the selection is gone.
  for (const route of held.splice(0)) await route.continue();
  await page.unroute(`${LIST}?*`);
  await expect(selection(page)).toContainText('No line selected');
  await loaded(page, 5000);
});
