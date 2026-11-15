// The Audit page, the first real module (docs/foundation/M1.md, section 5.1), on the page: the mock log on
// screen in the server's order, a filter, the search, the detail, the export file (P6) and a log that cannot
// be read (P4). The parity with the old page (P1, P2, P5) is proven on the server, in audit.test.ts.
import type { APIRequestContext } from '@playwright/test';
import {
  as,
  CHANGED,
  expect,
  findings,
  loaded,
  note,
  personFor,
  open,
  row,
  saved,
  selection,
  SERVER,
  shot,
  test,
  tickFilter,
  total,
} from './kit.ts';

const AUDIT = `${SERVER}/v1/audit/entries`;
const ITSELF = 'Defense Factory, by itself';
const number = (n: number): string => n.toLocaleString('en-SG');
interface Entry {
  id: string;
  kind: string;
  mode: string;
  who: string;
  what: string;
}
interface MockFile {
  format: string;
  version: number;
  exportedAt: string;
  entries: Entry[];
}

async function ask(request: APIRequestContext, query = ''): Promise<{ data: Entry[]; total: number }> {
  const answer = await request.get(`${AUDIT}${query}`);
  expect(answer.status(), query).toBe(200);
  return (await answer.json()) as { data: Entry[]; total: number };
}
const ids = (page: import('@playwright/test').Page, from: number, to: number): Promise<(string | null)[]> =>
  Promise.all(Array.from({ length: to - from }, (_, i) => row(page, from + i).getAttribute('data-row')));

test('Audit: the mock log in the server’s order, a filter, the search and the detail', async ({
  page,
  request,
}) => {
  await page.goto('/lines');
  await page.getByRole('link', { name: 'Audit' }).click();
  await loaded(page, 5000);
  await expect(page.getByText('Mock · sample data')).toBeVisible();
  const all = await ask(request, '?limit=12');
  expect(all.total).toBe(12_000);
  await expect(total(page)).toHaveText('12,000 lines');
  expect(await ids(page, 0, 12)).toEqual(all.data.map((e) => e.id));
  expect(await findings(page)).toEqual([]);
  await shot(page, 'audit-list');

  // A filter: the count and the first rows are the server's.
  await tickFilter(page, 'kind', 'declined');
  await loaded(page, 5000);
  const declined = await ask(request, '?kind=declined&limit=5');
  await expect(total(page)).toHaveText(`${number(declined.total)} lines`);
  expect(await ids(page, 0, 5)).toEqual(declined.data.map((e) => e.id));
  await expect(row(page, 0)).toContainText('declined');

  // The search, inside the filter.
  await page.getByRole('searchbox').fill('openssl');
  await expect(page).toHaveURL(/q=openssl/);
  await loaded(page, 5000);
  const found = await ask(request, '?kind=declined&q=openssl&limit=5');
  expect(found.total).toBeGreaterThan(0);
  expect(found.total).toBeLessThan(declined.total);
  await expect(total(page)).toHaveText(`${number(found.total)} lines`);
  expect(await ids(page, 0, 5)).toEqual(found.data.map((e) => e.id));

  // The detail: read only. It names the line, and it says that this is a mock line.
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText(found.data[0].id);
  await expect(detail).toContainText(found.data[0].what);
  await expect(detail).toContainText('MOCK');
  await expect(detail.getByRole('textbox')).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'audit-detail');
});

test('Audit: a name with a comma is one value of the filter, from the menu and from the address', async ({
  page,
  request,
}) => {
  await open(page, '/audit');
  await tickFilter(page, 'who', ITSELF);
  await loaded(page, 5000);
  const one = await ask(request, `?who=${encodeURIComponent('Defense Factory\\, by itself')}&limit=5`);
  expect(one.total).toBeGreaterThan(0);
  expect(one.data.every((e) => e.who === ITSELF)).toBe(true);
  await expect(total(page)).toHaveText(`${number(one.total)} lines`);
  expect(await ids(page, 0, 5)).toEqual(one.data.map((e) => e.id));

  // A second name: the two together, and not three names.
  await tickFilter(page, 'who', 'Mei Lin');
  await loaded(page, 5000);
  const two = await ask(
    request,
    `?who=${encodeURIComponent('Defense Factory\\, by itself,Mei Lin')}&limit=1`,
  );
  expect(two.total).toBeGreaterThan(one.total);
  await expect(total(page)).toHaveText(`${number(two.total)} lines`);

  // The address alone says the same question again.
  await page.goto(new URL(page.url()).pathname + new URL(page.url()).search);
  await loaded(page, 5000);
  await expect(total(page)).toHaveText(`${number(two.total)} lines`);
  await expect(page.locator('[data-filter="who"]')).toContainText('2');
});

test('P6 on the page: the export of a MOCK server is a mock file, by its name and by every line', async ({
  page,
  request,
}) => {
  await open(page, '/audit');
  const picked: string[] = [];
  for (const index of [1, 3, 6]) {
    await row(page, index).getByRole('checkbox').check();
    picked.push((await row(page, index).getAttribute('data-row'))!);
  }
  await expect(selection(page)).toContainText('3 lines selected');
  const some = await saved(page);
  const file = some.file as MockFile;
  expect(some.name).toMatch(/^defense-factory-memory-mock-\d{4}-\d\d-\d\d\.json$/);
  expect(file.format).toBe('defense-factory-memory-mock');
  expect(file.entries.map((e) => e.id).sort()).toEqual([...picked].sort());
  expect(file.entries.every((e) => e.mode === 'MOCK')).toBe(true);
  await expect(note(page, 'Exported 3 lines.')).toBeVisible();

  // All that match a filter: the file has exactly those lines.
  await tickFilter(page, 'kind', 'patched');
  await loaded(page, 5000);
  const n = (await ask(request, '?kind=patched&limit=1')).total;
  await page.getByRole('checkbox', { name: /^Select all .* that match$/ }).check();
  await expect(selection(page)).toContainText(`${number(n)} of ${number(n)} lines selected`);
  const every = (await saved(page)).file as MockFile;
  expect(every.entries).toHaveLength(n);
  expect(every.entries.every((e) => e.kind === 'patched' && e.mode === 'MOCK')).toBe(true);
});

test('P4 on the page: a log that cannot be read is an error, and never an empty list', async ({ page }) => {
  const UNREADABLE = 'The audit log could not be read.';
  let broken = true;
  await page.route(`${AUDIT}**`, async (route) => {
    if (broken) await route.fulfill({ status: 503, json: { error: UNREADABLE } });
    else await route.continue();
  });
  await page.goto('/audit');
  const alert = page.getByRole('alert').filter({ hasText: 'Could not load the lines' });
  await expect(alert).toContainText(UNREADABLE);
  await expect(page.getByText('No line yet')).toHaveCount(0);
  await expect(page.locator('[role="row"][data-index]')).toHaveCount(0);
  await expect(total(page)).toHaveText('Not loaded');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'audit-unreadable');

  // No line is on screen, so no line can be selected, and the export cannot be used.
  await expect(page.locator('[data-action="export"]')).toBeDisabled();

  // The log can be read again: one click, and the list is there.
  broken = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('12,000 lines');
});

test('Audit: who wrote a line and its approval show as on the old page', async ({ page }) => {
  // Three lab lines that the mock log does not have, given to the page in the place of the server's answer.
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const lines = [
    { id: 'l-3', at: at(3), kind: 'drop', mode: 'LAB', who: 'TEST approval by agent', approval: 'TEST' },
    { id: 'l-2', at: at(2), kind: 'approved', mode: 'LAB', who: 'Mei Lin', approval: 'HUMAN', ended: at(4) },
    { id: 'l-1', at: at(1), kind: 'handled', mode: 'LAB', who: 'TEST approval by agent, as Ben Tan' },
  ].map((line) => ({ ...line, what: `what ${line.id}`, outcome: `outcome ${line.id}` }));
  const agent = 'AI agent: 1 call, 900 tokens in, 120 out';
  Object.assign(lines[1], { agent });
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(5) } });
  });
  await open(page, '/audit');
  await expect(total(page)).toHaveText('3 lines');

  // A dropped file carries no approval: the page names the test agent, and no approval.
  await expect(row(page, 0)).toContainText('Test agent');
  await expect(row(page, 0)).not.toContainText('TEST approval');
  await expect(row(page, 2)).toContainText('Ben Tan');
  await expect(row(page, 2)).not.toContainText('TEST approval');
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('what l-3');
  await expect(detail).toContainText('LAB');
  await expect(detail).not.toContainText('Approval');
  await page.keyboard.press('Escape');

  // An approved line names its approval, the agent's use and the end of its work.
  await row(page, 1).getByRole('button').click();
  await expect(detail).toContainText('what l-2');
  await expect(detail.getByText('Approval')).toBeVisible();
  await expect(detail).toContainText('HUMAN');
  await expect(detail).toContainText(agent);
  await expect(detail.getByText('Work ended')).toBeVisible();
});

test('G13 on Audit: an "all that match" of an older list is refused', async ({ request }) => {
  // The page sends "all that match" with the revision that it saw. Another revision is refused (G13 on Audit).
  const stale = await request.post(`${AUDIT}/export`, {
    headers: { 'x-df-console': 'page' },
    data: { selection: { all: true, query: {}, except: [], rev: 'older' } },
  });
  expect(stale.status()).toBe(409);
  expect(((await stale.json()) as { error: string }).error).toBe(CHANGED);
});

test('Audit: "Import memory" shows for a person who may import, beside the saved views, and not for a reader', async ({
  page,
  request,
}) => {
  // The saved views once replaced the page's own tools, so the button never showed (found by the lab run of #336).
  await open(page, '/audit');
  await expect(total(page)).toHaveText(/lines?$/);
  await expect(page.getByRole('button', { name: 'Saved views' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import memory' })).toHaveCount(0);
  await as(page, await personFor(request, 'operations.memory-import'));
  await expect(page.getByRole('button', { name: 'Saved views' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import memory' })).toBeVisible();
});
