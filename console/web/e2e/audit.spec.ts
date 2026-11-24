// The Audit page, the first real module (docs/foundation/M1.md, section 5.1), on the page: the mock log on
// screen in the server's order, a filter, the search, the detail, the export file (P6) and a log that cannot
// be read (P4). The parity with the old page (P1, P2, P5) was proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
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
  // The Lines grid is already on the page: wait for the Audit page itself, or `loaded` is satisfied by the old grid (CI failed twice on this, 21 Nov 2026).
  await page.waitForURL(/\/audit/);
  await loaded(page, 5000);
  await expect(page.getByText('Mock · sample data')).toBeVisible();
  const all = await ask(request, '?limit=12');
  // 12,000 generated lines, and on top the real actions that earlier tests made on this server (the sample log keeps 200 at most).
  expect(all.total).toBeGreaterThanOrEqual(12_000);
  expect(all.total).toBeLessThanOrEqual(12_200);
  await expect(total(page)).toHaveText(`${number(all.total)} lines`);
  // Poll: the old Lines grid can still be on the page (rows `line-…`) for a moment after the link is clicked, with the same "12,000 lines".
  await expect.poll(() => ids(page, 0, 12), { timeout: 5000 }).toEqual(all.data.map((e) => e.id));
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

test('P4 on the page: a log that cannot be read is an error, and never an empty list', async ({
  page,
  request,
}) => {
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
  await expect(total(page)).toHaveText(`${number((await ask(request, '?limit=1')).total)} lines`);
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

// Goal 42, slice 2.2 (FUTURE rows 49 and 64): a fix that stopped offers its roll-back on the Audit line, in the old
// page's words. One click asks; a manager who did not ask decides in Approvals. A reader may not ask.
test('G42 M2.2: a stopped fix shows its roll-back offer, and asks it from the line', async ({
  page,
  request,
}) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const plan = (createdAt: string) => ({
    createdAt,
    files: ['lab-advisory.csv'],
    targets: [],
    digest: 'd'.repeat(64),
  });
  const curl = { name: 'curl-minimal', from: '8.0.0', to: '8.0.1' };
  const sudo = { name: 'sudo', from: '1.9.14', to: '1.9.15' };
  const lines = [
    {
      id: 'l-fix-2',
      at: at(2),
      kind: 'approved',
      mode: 'LAB',
      who: 'Mei Lin',
      approval: 'HUMAN',
      what: 'Stopped. 1 of 2 servers fixed',
      outcome: 'The fix stopped: lab-b not healthy after the fix. A person looks.',
      proof: {
        plan: plan(at(1)),
        results: [
          {
            server: 'lab-a',
            pkg: 'curl-minimal',
            fixedVersion: '8.0.1',
            status: 'fixed',
            checks: 1,
            note: '',
          },
          {
            server: 'lab-b',
            pkg: 'sudo',
            fixedVersion: '1.9.15',
            status: 'not-fixed',
            checks: 0,
            note: 'did not install',
          },
        ],
        finishedAt: at(3),
        openItems: [],
        mode: 'LAB',
        undo: [
          {
            server: 'lab-a',
            pkg: 'curl-minimal',
            transaction: 7,
            packages: [curl],
            state: 'offered',
            note: '',
          },
          {
            server: 'lab-b',
            pkg: 'sudo',
            transaction: 0,
            packages: [sudo],
            how: 'snapshot',
            state: 'offered',
            note: '',
          },
        ],
      },
    },
    {
      id: 'l-fix-1',
      at: at(1),
      kind: 'approved',
      mode: 'LAB',
      who: 'Mei Lin',
      approval: 'HUMAN',
      what: 'Rolled back and checked on 1 server',
      outcome: 'The roll-back is done.',
      proof: {
        plan: plan(at(0)),
        results: [
          {
            server: 'lab-a',
            pkg: 'curl-minimal',
            fixedVersion: '8.0.1',
            status: 'rolled-back',
            checks: 1,
            note: '',
          },
        ],
        finishedAt: at(1),
        openItems: [],
        mode: 'LAB',
        undo: [
          {
            server: 'lab-a',
            pkg: 'curl-minimal',
            transaction: 7,
            packages: [curl],
            state: 'done',
            note: 'Rolled back and checked: curl-minimal is 8.0.0 again.',
          },
        ],
      },
    },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(5) } });
  });
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const stopped = page.locator('[role="row"][data-row="l-fix-2"]');

  // The reader may read the offer, but may not ask: no Roll back action.
  await stopped.getByRole('checkbox').check();
  await expect(page.locator('[data-action="rollback"]')).toHaveCount(0);

  // The drawer gives each offer the old page's words: the package change, then the whole server with its restart.
  await stopped.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('Roll-back 1')).toBeVisible();
  await expect(drawer).toContainText('lab-a: curl-minimal back to 8.0.0');
  await expect(drawer.getByText('Roll-back 2')).toBeVisible();
  await expect(drawer).toContainText(
    'lab-b: the whole server back to the disk snapshot taken before the fix (sudo back to 1.9.14); the server restarts once',
  );
  await page.keyboard.press('Escape');

  // A person who may ask sees the action on a fix with an offer, and not on one with nothing to take back.
  await as(page, await personFor(request, 'operations.fix-rollback'));
  await stopped.getByRole('checkbox').check();
  await expect(page.locator('[data-action="rollback"]')).toBeVisible();
  await stopped.getByRole('checkbox').uncheck();
  const done = page.locator('[role="row"][data-row="l-fix-1"]');
  await done.getByRole('checkbox').check();
  await expect(page.locator('[data-action="rollback"]')).toHaveCount(0);

  // One click asks. Nothing runs: the request waits in Approvals for a manager who did not ask.
  await done.getByRole('checkbox').uncheck();
  await stopped.getByRole('checkbox').check();
  await page.locator('[data-action="rollback"]').click();
  await expect(note(page, 'Asked. A manager who did not ask decides, in Approvals.')).toBeVisible();
  await page.goto('/approvals');
  await expect(page.getByRole('row').filter({ hasText: 'Roll back a fix' })).toContainText(
    'Waits for a second person',
  );
  await shot(page, 'audit-rollback-asked');
});

// Goal 42, slice 2.3 (FUTURE row 51): the old proof page's "Print or save as PDF" is on the fix's proof drawer. The
// button asks the browser to print once, and the print view is the drawer's title and fields only, on white.
test('G42 M2.3: a fix’s proof prints as a PDF, and only the proof', async ({ page }) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const lines = [
    {
      id: 'l-proof',
      at: at(2),
      kind: 'approved',
      mode: 'LAB',
      who: 'Mei Lin',
      approval: 'HUMAN',
      what: 'Fixed 1 server with rsync',
      outcome: '1 of 1 server fixed and checked again.',
      proof: {
        plan: {
          createdAt: at(0),
          files: ['lab-advisory.csv'],
          targets: [{ server: 'lab-a', pkg: 'rsync', fixedVersion: '3.4.1' }],
          digest: 'd'.repeat(64),
        },
        results: [
          {
            server: 'lab-a',
            pkg: 'rsync',
            fixedVersion: '3.4.1',
            status: 'fixed',
            checks: 1,
            note: '',
          },
        ],
        finishedAt: at(1),
        openItems: [],
        mode: 'LAB',
        approver: 'Ben Tan',
        doer: 'AWS Systems Manager, fixed command',
        reviewer: 'Package read-back',
      },
    },
    // A line that is not a fix has no proof, so it offers no print.
    { id: 'l-plain', at: at(0), kind: 'handled', mode: 'LAB', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(3) } });
  });
  // Start light, so the look switch has one known label.
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await row(page, 0).getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('Approved by');
  const print = drawer.getByRole('button', { name: 'Print or save as PDF' });
  await expect(print).toBeVisible();

  // One click asks the browser to print, once, and writes no file by itself.
  await page.evaluate(() => {
    const seen = window as Window & { __printed?: number };
    seen.__printed = 0;
    window.print = () => {
      seen.__printed = (seen.__printed ?? 0) + 1;
    };
  });
  await print.click();
  expect(await page.evaluate(() => (window as Window & { __printed?: number }).__printed)).toBe(1);

  // The print view: the drawer's title and proof fields, and nothing of the rest of the page.
  await page.emulateMedia({ media: 'print' });
  await expect(drawer).toContainText('Fixed 1 server with rsync');
  await expect(drawer).toContainText('1 of 1 server fixed and checked again.');
  await expect(drawer).toContainText('Ben Tan');
  await expect(page.getByRole('navigation', { name: 'Console' })).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Audit' })).toBeHidden();
  await expect(row(page, 0)).toBeHidden();
  await expect(print).toBeHidden();
  await expect(drawer.getByRole('button', { name: 'Close' })).toBeHidden();

  // Always light: the same proof printed while the console itself is dark.
  await page.emulateMedia({ media: 'screen' });
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await row(page, 0).getByRole('button').first().click();
  await expect(drawer.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const look = await drawer.evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, color: style.color };
  });
  expect(look).toEqual({ background: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)' });

  // Only a fix with a proof offers the print: a read line does not.
  await page.emulateMedia({ media: 'screen' });
  await drawer.getByRole('button', { name: 'Close' }).click();
  await row(page, 1).getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.getByRole('button', { name: 'Print or save as PDF' })).toHaveCount(0);
});

// Goal 42, slice 3.1 (FUTURE row 56): a patch install's proof, on its Audit line. The drawer says what the install
// did, whether a restart was allowed, how many patches the set had, and each server's missing and restart-pending
// before and after, with its result. A line with no patch proof shows none of these rows.
test('G42 M3.1: a patched line shows the install’s proof, before and after on each server', async ({
  page,
}) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const state = (server: string, missing: number, restartPending: number, minute: number) => ({
    server,
    operation: 'Install',
    at: at(minute),
    missing,
    security: 0,
    installed: 40,
    restartPending,
    failed: 0,
  });
  const lines = [
    {
      id: 'l-patch',
      at: at(20),
      kind: 'patched',
      mode: 'MOCK',
      who: 'Defense Factory, by itself',
      approval: 'TEST',
      what: 'Weekly patching: 98 patches on 2 servers (lab-a, lab-b), no restart',
      outcome: 'Installed and read back on 2 servers; restart pending: lab-a.',
      patch: {
        before: [state('lab-a', 98, 0, 5), state('lab-b', 12, 1, 5)],
        after: [state('lab-a', 0, 2, 15), state('lab-b', 0, 0, 15)],
        results: [
          { server: 'lab-a', status: 'installed', note: 'Patch Manager reports the install as done.' },
          { server: 'lab-b', status: 'installed', note: 'Patch Manager reports the install as done.' },
        ],
        restart: false,
        patches: 98,
        startedAt: at(10),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Systems Manager, AWS document AWS-RunPatchBaseline',
        reviewer: 'Patch state read back from AWS Patch Manager',
      },
    },
    // A line that is not a patch install has no patch proof, so it draws no per-server row.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const patched = page.locator('[role="row"][data-row="l-patch"]');
  await patched.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // What the install did: the outcome, the restart that was not allowed, and the size of the approved set.
  await expect(field('Proof')).toHaveText('Installed and read back on 2 servers; restart pending: lab-a.');
  await expect(field('Restart')).toHaveText('The servers were not allowed to restart.');
  await expect(field('Patches')).toHaveText('98 patches in the approved set');
  // Each server, before and after, with what became of it.
  await expect(field('Server lab-a')).toHaveText(
    'Missing before 98, after 0; waiting for a restart before 0, after 2. Result: installed.',
  );
  await expect(field('Server lab-b')).toHaveText(
    'Missing before 12, after 0; waiting for a restart before 1, after 0. Result: installed.',
  );
  // Who approved it, and that it was a test approval.
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-patch-proof');
  await page.keyboard.press('Escape');

  // A line with no patch proof draws no per-server row.
  await row(page, 1).getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Server lab-/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Patches$/ })).toHaveCount(0);
});

// Goal 42, slice 3.2 (FUTURE row 57): a rule fix's proof, on its Audit line. The drawer says what the job did ("Prowler
// checked again"), one field for each finding with PASS or FAIL before and after, which rows were picked for a fix, and
// who approved it. A line with no rule proof shows none of these rows.
test('G42 M3.2: a rule fix’s line shows its proof, one row per finding before and after', async ({
  page,
}) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const ruleRow = (rule: string, resource: string, after: string, picked: boolean) => ({
    rule,
    title: 'S3 buckets have versioning turned on',
    severity: 'medium',
    resource,
    before: 'FAIL',
    after,
    picked,
  });
  const lines = [
    {
      id: 'l-rules',
      at: at(20),
      kind: 'rule-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Rule fixes on this project’s resources, 2 fixes on 2 resources',
      outcome:
        '2 fixes on 2 resources made. Prowler checked again: 2 of 2 approved findings pass now. 1 finding on this project’s resources still fails.',
      rules: {
        results: [
          { fix: 'bucket-versioning', resource: 'sample-lab-bucket-a', status: 'fixed', note: '' },
          { fix: 'bucket-versioning', resource: 'sample-lab-bucket-b', status: 'fixed', note: '' },
        ],
        rows: [
          ruleRow('s3_bucket_object_versioning', 'sample-lab-bucket-a', 'PASS', true),
          ruleRow('s3_bucket_object_versioning', 'sample-lab-bucket-b', 'PASS', true),
          ruleRow('ec2_instance_detailed_monitoring_enabled', 'sample-server-a', 'FAIL', false),
        ],
        startedAt: at(10),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Systems Manager, fixed command',
        reviewer: 'Rule checked again by Prowler',
      },
    },
    // A line that is not a rule fix has no rule proof, so it draws no finding row.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const ruleFix = page.locator('[role="row"][data-row="l-rules"]');
  await ruleFix.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // The note of the job: the fixes and resources that were made, and that Prowler checked again.
  await expect(field('Proof')).toContainText(
    '2 fixes on 2 resources made. Prowler checked again: 2 of 2 approved findings pass now.',
  );
  // One field for each finding of the proof, with PASS or FAIL before and after.
  await expect(field('Finding 1')).toHaveText(
    'S3 buckets have versioning turned on (s3_bucket_object_versioning) on sample-lab-bucket-a: FAIL before, PASS after. Picked for a fix.',
  );
  await expect(field('Finding 3')).toHaveText(
    'S3 buckets have versioning turned on (ec2_instance_detailed_monitoring_enabled) on sample-server-a: FAIL before, FAIL after.',
  );
  // Which rows were picked, and who approved the fix.
  await expect(field('Picked')).toHaveText('2 of 3 findings picked for a fix');
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-rules-proof-light');

  // The same rows in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await ruleFix.getByRole('button').first().click();
  await expect(field('Picked')).toHaveText('2 of 3 findings picked for a fix');
  await shot(page, 'audit-rules-proof-dark');
  await page.keyboard.press('Escape');

  // A line with no rule proof draws no finding row.
  await row(page, 1).getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Finding \d+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Picked$/ })).toHaveCount(0);
});

// Goal 42, slice 3.3 (FUTURE row 58): an image replace or a roll-back shows its proof on its Audit line: how it ended,
// the approved image (or the image the servers went back to), and each server's image and patch state before and after,
// with its result. A made image shows its image, that it is available, that the builder is online again, and the time.
// A line with no image proof shows none of these rows.
test('G42 M3.3: an image replace, a roll-back and a made image show their proof', async ({ page }) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const IMAGE = 'defense-factory-image-20261111-031500';
  const state = (server: string, missing: number, restartPending: number) => ({
    server,
    operation: 'Scan',
    at: at(5),
    missing,
    security: 0,
    installed: 40,
    restartPending,
    failed: 0,
  });
  const serverImage = (server: string, image: string, patch?: ReturnType<typeof state>) => ({
    server,
    image,
    ...(patch ? { patch } : {}),
  });
  const lines = [
    {
      id: 'l-image',
      at: at(20),
      kind: 'image-replace',
      mode: 'LAB',
      who: 'Mei Lin',
      approval: 'TEST',
      what: `Replace 2 servers with image ${IMAGE}, one at a time`,
      outcome: 'Replaced and checked 2 servers, one at a time.',
      image: {
        kind: 'replace',
        image: IMAGE,
        results: [
          { server: 'lab-a', from: 'base image', to: IMAGE, status: 'replaced', note: '' },
          { server: 'lab-b', from: 'base image', to: IMAGE, status: 'replaced', note: '' },
        ],
        before: [
          serverImage('lab-a', 'base image', state('lab-a', 98, 0)),
          serverImage('lab-b', 'base image', state('lab-b', 12, 1)),
        ],
        after: [
          serverImage('lab-a', IMAGE, state('lab-a', 0, 2)),
          serverImage('lab-b', IMAGE, state('lab-b', 0, 0)),
        ],
        startedAt: at(5),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Systems Manager, copy command',
        reviewer: 'Patch state read back from AWS Patch Manager',
      },
    },
    {
      id: 'l-back',
      at: at(10),
      kind: 'image-rollback',
      mode: 'LAB',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Roll back 2 servers to the image before',
      outcome: 'Rolled back and checked 1 server, one at a time.',
      image: {
        kind: 'roll-back',
        image: 'base image',
        results: [{ server: 'lab-a', from: IMAGE, to: 'base image', status: 'replaced', note: '' }],
        before: [serverImage('lab-a', IMAGE, state('lab-a', 0, 2))],
        after: [serverImage('lab-a', 'base image', state('lab-a', 3, 0))],
        startedAt: at(8),
        finishedAt: at(10),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Systems Manager, copy command',
        reviewer: 'Patch state read back from AWS Patch Manager',
      },
    },
    {
      id: 'l-made',
      at: at(8),
      kind: 'image-made',
      mode: 'LAB',
      who: 'Defense Factory, by itself',
      what: '📸 Image made',
      outcome: `Image ${IMAGE} is ready, in 5 minutes. lab-a is online again.`,
      made: { image: IMAGE, ok: true, online: true, finishedAt: at(8) },
    },
    // A line that is not an image change has no image proof, so it draws none of these rows.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'LAB', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('4 lines');
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // The replace: how it ended, the approved image, and each server's image and patch state before and after.
  await page.locator('[role="row"][data-row="l-image"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText('Replaced and checked 2 servers, one at a time.');
  await expect(field('Approved image')).toHaveText(IMAGE);
  await expect(field('Server lab-a')).toHaveText(
    `Image before Base image, after ${IMAGE}; missing before 98, after 0; waiting for a restart before 0, after 2. Result: replaced.`,
  );
  await expect(field('Server lab-b')).toHaveText(
    `Image before Base image, after ${IMAGE}; missing before 12, after 0; waiting for a restart before 1, after 0. Result: replaced.`,
  );
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-image-proof-light');

  // The same proof in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('[role="row"][data-row="l-image"]').getByRole('button').first().click();
  await expect(field('Approved image')).toHaveText(IMAGE);
  await shot(page, 'audit-image-proof-dark');
  await page.keyboard.press('Escape');

  // A roll-back names the image the servers went back to.
  await page.locator('[role="row"][data-row="l-back"]').getByRole('button').first().click();
  await expect(field('Proof')).toHaveText('Rolled back and checked 1 server, one at a time.');
  await expect(field('Back to')).toHaveText('Base image');
  await expect(field('Server lab-a')).toHaveText(
    `Image before ${IMAGE}, after Base image; missing before 0, after 3; waiting for a restart before 2, after 0. Result: replaced.`,
  );
  await page.keyboard.press('Escape');

  // A made image: the image, that it is available, that the builder is online again, and the time it ended.
  await page.locator('[role="row"][data-row="l-made"]').getByRole('button').first().click();
  await expect(field('Image')).toHaveText(IMAGE);
  await expect(field('Available')).toHaveText('Yes');
  await expect(field('Builder online again')).toHaveText('Yes');
  await expect(field('Finished')).toContainText('Nov 2026');
  await expect(drawer.locator('dt', { hasText: /^Server lab-/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A line with no image proof draws no image row.
  await page.locator('[role="row"][data-row="l-plain"]').getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Approved image$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Available$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Server lab-/ })).toHaveCount(0);
});

// Goal 42, slice 3.4 (FUTURE row 59): a tidy-up shows its proof on its Audit line: one row for each leftover with its
// kind, its name and that it was deleted, how many the read-back still holds, the money saved each month, and who
// approved it. A line with no tidy proof shows none of these rows.
test('G42 M3.4: a tidy-up’s line shows one row per leftover, the read-back and the saved money', async ({
  page,
}) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const lines = [
    {
      id: 'l-tidy',
      at: at(20),
      kind: 'tidied',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Delete 2 leftovers: sample-leftover-disk, sample-leftover-snapshot',
      outcome: '2 leftovers deleted. AWS read back: all of them are gone. Saves up to USD 0.15 a month.',
      tidy: {
        results: [
          { kind: 'disk', name: 'sample-leftover-disk', monthly: 0.1, status: 'deleted', note: '' },
          {
            kind: 'snapshot',
            name: 'sample-leftover-snapshot',
            monthly: 0.05,
            status: 'deleted',
            note: '',
          },
        ],
        left: 0,
        startedAt: at(10),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Systems Manager, delete command',
        reviewer: 'AWS read back',
      },
    },
    // A line that is not a tidy-up has no tidy proof, so it draws no leftover row and no saved field.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const tidy = page.locator('[role="row"][data-row="l-tidy"]');
  await tidy.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // One row for each leftover, the read-back, the saved money and who approved it.
  await expect(field('Leftover 1')).toHaveText('disk sample-leftover-disk: deleted.');
  await expect(field('Leftover 2')).toHaveText('snapshot sample-leftover-snapshot: deleted.');
  await expect(field('Read back')).toHaveText('Still there after the read-back: 0');
  await expect(field('Saves')).toHaveText('Saves up to USD 0.15 a month');
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-tidy-proof-light');

  // The same proof in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await tidy.getByRole('button').first().click();
  await expect(field('Saves')).toHaveText('Saves up to USD 0.15 a month');
  await shot(page, 'audit-tidy-proof-dark');
  await page.keyboard.press('Escape');

  // A line with no tidy proof draws no leftover row and no saved field.
  await page.locator('[role="row"][data-row="l-plain"]').getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Leftover \d+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Saves$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Read back$/ })).toHaveCount(0);
});

// Goal 42, slice 3.7 (FUTURE row 63): a fix over several servers lists its batches on its Audit line, in order, each
// with the servers and "Fixed, healthy" (an unhealthy batch names the server that was sick), and a health check after
// each one. A line with no batches draws none of these fields.
test('G42 M3.7: a fleet fix’s line lists its batches in order, with a health check after each', async ({
  page,
}) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const fixed = (server: string) => ({
    server,
    pkg: 'gawk',
    fixedVersion: '5.3.2',
    status: 'fixed',
    note: 'Checked again.',
  });
  const lines = [
    {
      id: 'l-fleet',
      at: at(20),
      kind: 'approved',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Fix gawk on 4 servers',
      outcome: '4 of 4 servers fixed and checked again.',
      proof: {
        plan: { files: ['fleet-batches-notice.csv'] },
        results: ['sample-a', 'sample-b', 'sample-c', 'sample-d'].map(fixed),
        finishedAt: at(20),
        openItems: [],
        batches: [
          { servers: ['sample-a'], state: 'healthy', note: 'It restarts once.' },
          { servers: ['sample-b', 'sample-c'], state: 'unhealthy', note: '', sick: ['sample-c'] },
          { servers: ['sample-d'], state: 'not-started', note: '' },
        ],
      },
    },
    // A line that is not a fleet fix has no batches, so it draws no batch field and no health-check field.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  await page.locator('[role="row"][data-row="l-fleet"]').getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // One field for each batch, in order; the second batch names the server that was sick, then the one that passed.
  await expect(field('Batch 1')).toHaveText('sample-a: ✅ Fixed, healthy.');
  await expect(field('Batch 2')).toHaveText(
    'sample-c: ⚠️ Fixed, but not healthy. sample-b: ✅ Fixed, healthy.',
  );
  await expect(field('Batch 3')).toHaveText('sample-d: ⏸️ Not started.');
  await expect(field('Health check')).toHaveText('After each batch.');
  const labels = await drawer.locator('dt').allTextContents();
  const batchAt = (n: number): number => labels.indexOf(`Batch ${n}`);
  expect(batchAt(1)).toBeGreaterThan(-1);
  expect(batchAt(2)).toBeGreaterThan(batchAt(1));
  expect(batchAt(3)).toBeGreaterThan(batchAt(2));
  await shot(page, 'audit-fleet-proof-light');

  // The same list in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.locator('[role="row"][data-row="l-fleet"]').getByRole('button').first().click();
  await expect(field('Batch 1')).toHaveText('sample-a: ✅ Fixed, healthy.');
  await shot(page, 'audit-fleet-proof-dark');
  await page.keyboard.press('Escape');

  // A line with no batches draws no batch field and no health-check field.
  await page.locator('[role="row"][data-row="l-plain"]').getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Batch \d+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Health check$/ })).toHaveCount(0);
});

// Goal 42, slice 3.5 (FUTURE row 61): a container rebuild shows its proof on its Audit line: one field for each image
// with its tag, its new tag, its result, whether Trivy read it and the known vulnerabilities before and after, then one
// field for each library with its version before and after and the version that Trivy and the Amazon Linux advisories
// name. A very long proof stops at 50 rows and says how many are left. A line with no containers proof shows none.
test('G42 M3.5: a container rebuild’s line shows a row per image and per library', async ({ page }) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const row = (name: string, was: string, now: string, trivy: string, alas: string, state: string) => ({
    name,
    was,
    now,
    trivy,
    alas,
    state,
  });
  const image = (tag: string, rows: ReturnType<typeof row>[]) => ({
    tag,
    newTag: `${tag}-on-2023.12.20261109.0`,
    base: '2023.12.20261109.0',
    oldDigest: '5a3c1e9d2b40',
    newDigest: '5a3c1efeeeee',
    before: 34,
    after: 0,
    scanned: true,
    baseNow: 'Amazon Linux 2023.12.20261109',
    baseOk: true,
    rows,
    feed: 'Sample advisory data. Nothing real ran.',
  });
  const lines = [
    {
      id: 'l-containers',
      at: at(20),
      kind: 'container-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Rebuild 1 image on the newest Amazon Linux base (2023.12.20261109.0): sample-a-old as sample-a-old-on-2023.12.20261109.0. Each old tag stays.',
      outcome:
        '1 of 1 image rebuilt. sample-a-old-on-2023.12.20261109.0: all 2 libraries that had a finding are at or above the fixed version in Trivy and in the Amazon Linux advisories. The new scan lists no known vulnerability.',
      containers: {
        results: [
          {
            tag: 'sample-a-old',
            newTag: 'sample-a-old-on-2023.12.20261109.0',
            status: 'rebuilt',
            note: 'sample-a-old-on-2023.12.20261109.0 is in the sample repo.',
          },
        ],
        images: [
          image('sample-a-old', [
            row('sample-openssl-libs', '3.0.1-1', '3.0.9-1', '3.0.9-1', '3.0.9-1', 'fixed'),
            row('sample-glibc', '2.34-1', '', '2.34-3', '2.34-3', 'gone'),
            // 51 more rows: the drawer stops at 50 library rows and says how many are left (no scrolling list).
            ...Array.from({ length: 51 }, (_, i) =>
              row(`sample-other-${i + 1}`, '1.0-1', '1.0-2', '1.0-2', '1.0-2', 'fixed'),
            ),
          ]),
        ],
        startedAt: at(10),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'Docker',
        reviewer: 'Trivy and the Amazon Linux advisories',
      },
    },
    // A line that is not a container rebuild has no containers proof, so it draws no image and no library row.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const rebuild = page.locator('[role="row"][data-row="l-containers"]');
  await rebuild.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // One field for the image: its tag, its new tag, its result, that Trivy read it, and the counts.
  await expect(field('Image sample-a-old')).toHaveText(
    'New tag sample-a-old-on-2023.12.20261109.0; result rebuilt; scanned: Yes; known vulnerabilities before 34, after 0.',
  );
  // One field for each library, in the drawer, with the version before and after and both sources' fixed version.
  await expect(field('Library 1')).toHaveText(
    'sample-openssl-libs: was 3.0.1-1, now 3.0.9-1; Trivy 3.0.9-1, advisories 3.0.9-1; fixed.',
  );
  await expect(field('Library 2')).toHaveText(
    'sample-glibc: was 2.34-1, now none; Trivy 2.34-3, advisories 2.34-3; gone.',
  );
  // 53 rows in the proof: the drawer draws 50 and names the 3 that are left.
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(50);
  await expect(field('More rows')).toHaveText('3 more rows');
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-containers-proof-light');

  // The same rows in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await rebuild.getByRole('button').first().click();
  await expect(field('Image sample-a-old')).toContainText('result rebuilt');
  await expect(field('More rows')).toHaveText('3 more rows');
  await shot(page, 'audit-containers-proof-dark');
  await page.keyboard.press('Escape');

  // A line with no containers proof draws no image and no library row.
  await page.locator('[role="row"][data-row="l-plain"]').getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Image \S+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^More rows$/ })).toHaveCount(0);
});

// Goal 42, slice 3.6 (FUTURE row 61): a function fix shows its proof on its Audit line: one field for each function
// with its result, its runtime state, whether it was scanned and run, whether OSV judged every library and how many
// known vulnerabilities are left, then one field for each library with what it was, what it is now, what the function
// says and the version that Trivy and OSV fix it in. A very long proof stops at 50 rows and says how many are left. A
// line with no functions proof shows none.
test('G42 M3.6: a function fix’s line shows a row per function and per library', async ({ page }) => {
  const at = (minute: number): string => new Date(Date.UTC(2026, 10, 12, 9, minute)).toISOString();
  const lib = (name: string, was: string, now: string, inside: string) => ({
    name,
    was,
    now,
    inside,
    trivy: now,
    osv: now,
    ids: ['SAMPLE-CVE-21'],
    state: 'fixed',
  });
  const fn = (name: string, more: Record<string, unknown> = {}) => ({
    name,
    oldSha: 'a1b2c3d4e5f6',
    newSha: 'a1b2c3ffffff',
    scanned: true,
    invoked: true,
    osvOk: true,
    libs: [],
    left: 0,
    feed: 'Sample advisory data. Nothing real ran.',
    ...more,
  });
  const lines = [
    {
      id: 'l-functions',
      at: at(20),
      kind: 'function-fix',
      mode: 'MOCK',
      who: 'Mei Lin',
      approval: 'TEST',
      what: 'Fix 2 functions of this lab: sample-fn-old-runtime (runtime python3.8 to python3.13); sample-fn-old-library (urllib3 to the newest release, which can be a major change).',
      outcome:
        '2 of 2 functions proven fixed. sample-fn-old-runtime: runs python3.13, and the function says so itself. sample-fn-old-library: all 1 library that had a finding is at or above the fixed version in Trivy and in OSV.',
      functions: {
        results: [
          { name: 'sample-fn-old-runtime', status: 'done', note: 'Changed and read back.' },
          { name: 'sample-fn-old-library', status: 'done', note: 'Changed and read back.' },
        ],
        functions: [
          fn('sample-fn-old-runtime', {
            runtime: {
              was: 'python3.8',
              now: 'python3.13',
              inside: '3.13',
              to: 'python3.13',
              state: 'fixed',
            },
          }),
          fn('sample-fn-old-library', {
            osvOk: false,
            libs: [
              lib('urllib3', '1.26.4', '1.26.19', '1.26.19'),
              // 50 more rows: the drawer stops at 50 library rows and says how many are left (no scrolling list).
              ...Array.from({ length: 50 }, (_, i) =>
                lib(`sample-other-${i + 1}`, '1.0.1', '1.0.2', '1.0.2'),
              ),
            ],
          }),
        ],
        startedAt: at(10),
        finishedAt: at(20),
        approver: 'TEST approval by agent, as Mei Lin (Manager)',
        approval: 'TEST',
        doer: 'AWS Lambda',
        reviewer: 'Trivy and OSV',
      },
    },
    // A line that is not a function fix has no functions proof, so it draws no function and no library row.
    { id: 'l-plain', at: at(1), kind: 'handled', mode: 'MOCK', who: 'Mei Lin', what: 'Read a notice' },
  ];
  await page.route(new RegExp(`^${AUDIT}(\\?.*)?$`), async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const from = Number(query.get('offset') ?? 0);
    const data = lines.slice(from, from + Number(query.get('limit') ?? 200));
    await route.fulfill({ json: { data, total: lines.length, rev: 'r1', asOf: at(30) } });
  });
  await page.addInitScript(() => localStorage.setItem('df-console-look', 'light'));
  await open(page, '/audit');
  await expect(total(page)).toHaveText('2 lines');
  const fix = page.locator('[role="row"][data-row="l-functions"]');
  await fix.getByRole('button').first().click();
  const drawer = page.getByRole('dialog');
  const field = (label: string) =>
    drawer.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

  // One field for each function: its result, its runtime state, the scan and the run, and whether OSV judged every
  // library. The second function says that its runtime did not change and that OSV did not answer.
  await expect(field('Function sample-fn-old-runtime')).toHaveText(
    'Result fixed; runtime was python3.8, AWS says python3.13, the function says it runs Python 3.13; the runtime is fixed; scanned: Yes; run: Yes; libraries judged: Yes; known vulnerabilities left 0.',
  );
  await expect(field('Function sample-fn-old-library')).toHaveText(
    'Result changed, not proven; no runtime change; scanned: Yes; run: Yes; libraries judged: No; known vulnerabilities left 0.',
  );
  // One field for each library, in the drawer, with the version before and after, what the function says, and both
  // sources' fixed version.
  await expect(field('Library 1')).toHaveText(
    'urllib3: was 1.26.4, now 1.26.19, the function says 1.26.19; Trivy fixed in 1.26.19, OSV fixed in 1.26.19; fixed.',
  );
  // 51 rows in the proof: the drawer draws 50 and names the 1 that is left.
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(50);
  await expect(field('More rows')).toHaveText('1 more row');
  await expect(field('Approved by')).toHaveText('TEST approval by agent, as Mei Lin (Manager)');
  await expect(field('Approval')).toHaveText('Test approval by agent. Not a human approval.');
  await shot(page, 'audit-functions-proof-light');

  // The same rows in the dark look.
  await drawer.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await fix.getByRole('button').first().click();
  await expect(field('Function sample-fn-old-runtime')).toContainText('the runtime is fixed');
  await expect(field('More rows')).toHaveText('1 more row');
  await shot(page, 'audit-functions-proof-dark');
  await page.keyboard.press('Escape');

  // A line with no functions proof draws no function and no library row.
  await page.locator('[role="row"][data-row="l-plain"]').getByRole('button').first().click();
  await expect(drawer).toContainText('Read a notice');
  await expect(drawer.locator('dt', { hasText: /^Function \S+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^Library \d+$/ })).toHaveCount(0);
  await expect(drawer.locator('dt', { hasText: /^More rows$/ })).toHaveCount(0);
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
