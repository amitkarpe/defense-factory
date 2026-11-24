// Goal N (#577): the Today wizard, in MOCK. Ben Tan (Executor, doer) goes through the five steps and asks ONE approval
// request for the Patch-now row; Mei Lin (Approver, checker) decides; the page follows the install, the check again
// and the proof; the summary says what was decided.
//
// The MOCK sample keeps its patch state for the whole run and has no reset: an earlier spec (operations.spec.ts) has
// installed its ten patches by the time this one runs. So this spec gives the four read and ask routes of the patch
// flow a small stand-in with the same shapes, and the real console serves the rest (the person switch, the rules, the
// notices, the images). The real ask, decision and install are walked by operations.spec.ts (M5) on the real sample.
import { as, expect, findings, shot, test } from './kit.ts';

const SOURCE = { readAt: '2026-11-22T01:00:00Z', fromCache: false, ok: true };
const SERVER_A = {
  server: 'sample-server-a',
  operation: 'Scan',
  at: '2026-11-22T01:00:00Z',
  installed: 5,
  restartPending: 0,
  failed: 0,
};
const BASE = {
  intelSources: { kev: SOURCE, epss: SOURCE },
  scope: { account: 'sample-lab', region: 'sample-region' },
  summary: 'Sample.',
  schedule: null,
  due: { at: '2026-11-29T02:00:00Z', overdue: false },
  set: 'sample-set-today',
};
const BEFORE = {
  ...BASE,
  servers: [{ ...SERVER_A, missing: 2, security: 2 }],
  missing: [
    {
      name: 'sample-openssl',
      version: '3.0.9-1',
      severity: 'Critical',
      security: true,
      cves: ['CVE-2026-0100'],
      servers: ['sample-server-a'],
    },
    {
      name: 'sample-zlib',
      version: '1.2.13-1',
      severity: 'Medium',
      security: true,
      cves: ['CVE-2026-0101'],
      servers: ['sample-server-a'],
    },
  ],
  intel: [
    {
      cve: 'CVE-2026-0100',
      kev: { state: 'listed', since: '2026-11-01' },
      epss: { state: 'scored', score: 0.5, percentile: 0.9, date: '2026-11-22' },
    },
    {
      cve: 'CVE-2026-0101',
      kev: { state: 'not-listed' },
      epss: { state: 'scored', score: 0.002, percentile: 0.1, date: '2026-11-22' },
    },
  ],
  patches: 2,
};
const AFTER = {
  ...BASE,
  servers: [{ ...SERVER_A, operation: 'Install', missing: 0, security: 0 }],
  missing: [],
  intel: [],
  patches: 0,
};

test('Today: Ben asks one request, Mei decides, the install and the proof follow, the summary says it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 1100 });

  // The stand-in for the patch flow. `phase` is what the bridge would say now.
  let phase: 'before' | 'asked' | 'approved' | 'done' = 'before';
  let jobReads = 0;
  let asked: unknown;
  let deferred: unknown;
  const REQUEST = 'patch-install.today-1';
  await page.route('**/v1/operations/patching', (route) =>
    route.fulfill({ json: phase === 'done' ? AFTER : BEFORE }),
  );
  await page.route('**/v1/operations/commands/patch-install', (route) => {
    asked = route.request().postDataJSON();
    phase = 'asked';
    return route.fulfill({ json: { command: { id: 'today-1', state: 'asked' } } });
  });
  await page.route(`**/v1/operations/requests/${REQUEST}`, (route) =>
    route.fulfill({
      json: {
        id: REQUEST,
        command: 'today-1',
        action: 'operations.patch-install',
        name: 'Install the missing patches',
        target: 'sample-set-today',
        askedBy: 'Ben Tan',
        askedAt: '2026-11-24T02:00:00Z',
        state: phase === 'asked' ? 'asked' : 'done',
        stateText: phase === 'asked' ? 'Waits for a second person' : 'Done',
        decidedBy: phase === 'asked' ? '' : 'Mei Lin',
        ...(phase === 'asked' ? {} : { jobId: 'today-job' }),
      },
    }),
  );
  await page.route('**/v1/operations/patching/jobs/today-job', (route) => {
    // The first read finds the install running; the second finds it done, and the servers are then checked again.
    const done = ++jobReads > 1;
    if (done) phase = 'done';
    return route.fulfill({
      json: {
        kind: 'install',
        state: done ? 'done' : 'running',
        results: [{ server: 'sample-server-a', status: done ? 'installed' : 'installing', note: '' }],
        ...(done ? { proof: { patches: 2 }, entryId: 'sample-line-1' } : {}),
      },
    });
  });
  await page.route('**/v1/deferrals/commands/record', (route) => {
    deferred = route.request().postDataJSON();
    return route.fulfill({ json: { command: { id: 'today-defer', state: 'done' } } });
  });

  const step = (n: number, state: string) =>
    expect(page.locator(`[data-part="stepper"] [data-step="${n}"]`)).toHaveAttribute('data-state', state);
  const item = (name: string) => page.locator('[data-part="today-item"]').filter({ hasText: name });
  const next = page.locator('[data-action="today-next"]');

  // 1 Inbox: Ben sees today's tasks and which sources have no route. Nothing changes here.
  await page.goto('/today');
  await as(page, 'Ben Tan');
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await step(1, 'current');
  await expect(page.getByText('Sample data.').first()).toBeVisible();
  await expect(page.getByText('sample-openssl')).toBeVisible();
  await expect(page.getByText('sample-zlib')).toBeVisible();
  await expect(page.getByText('S3 and security group findings')).toBeVisible();
  await expect(page.getByText('Skipped here: the console has no read route of its own')).toBeVisible();
  await expect(page.getByText('Notices read so far')).toBeVisible();
  await shot(page, 'today-1-inbox');
  expect(await findings(page)).toEqual([]);
  await next.click();

  // 2 Decide: the choice starts from the call. Ben puts zlib on Defer, which needs a reason.
  await step(2, 'current');
  await expect(item('sample-openssl').locator('[data-choice="now"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(item('sample-zlib').locator('[data-choice="plan"]')).toHaveAttribute('aria-pressed', 'true');
  await item('sample-zlib').locator('[data-choice="defer"]').click();
  await expect(next).toBeDisabled();
  await item('sample-zlib').getByLabel('Why you wait').fill('The window is next week; no exploit seen.');
  await expect(next).toBeEnabled();
  await shot(page, 'today-2-decide');
  await next.click();

  // 3 Bundle: ONE request for the Patch-now row. The page says the install covers the whole list.
  await step(3, 'current');
  await expect(page.getByText('1 of 2')).toBeVisible();
  await expect(page.getByText('covers the whole list of 2 missing patches')).toBeVisible();
  await shot(page, 'today-3-bundle');
  await page.locator('[data-action="today-ask"]').click();

  // 4 Waits for the Approver: asked by the Executor (doer), nothing runs.
  await step(4, 'current');
  expect((asked as { input: { set: string; restart: boolean } }).input).toEqual({
    set: 'sample-set-today',
    restart: false,
  });
  expect((deferred as { input: { key: string; reason: string; days: number } }).input).toMatchObject({
    reason: 'The window is next week; no exploit seen.',
  });
  await expect(page.locator('[data-part="today-asked"]')).toContainText('Asked by Ben Tan (Executor (doer))');
  await expect(page.locator('[data-part="today-waits"]')).toContainText('Approver (checker) who did not ask');
  await expect(page.locator('[data-part="today-installed"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open Approvals' })).toHaveAttribute('href', '/approvals');
  await shot(page, 'today-4-waits');

  // Mei, who did not ask, decides in Approvals. The page keeps its place while the person changes (same tab).
  await as(page, 'Mei Lin');
  await step(4, 'current');
  await expect(page.locator('[data-part="today-waits"]')).toBeVisible();
  phase = 'approved';

  // After Approve the install runs, the servers are checked again, and the proof line says who asked and who approved.
  await expect(page.locator('[data-part="today-approved"]')).toContainText(
    'Approved by Mei Lin (Approver (checker))',
    {
      timeout: 20_000,
    },
  );
  await expect(page.locator('[data-part="today-installed"]')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-part="today-recheck"]')).toContainText('no patch is missing now');
  await expect(page.locator('[data-part="today-proof"]')).toContainText(
    '2 patches installed on 1 server. Asked by Ben Tan, approved by Mei Lin. Audit line sample-line-1.',
  );
  await expect(page.getByRole('link', { name: 'Open Audit' })).toHaveAttribute('href', '/audit');
  await shot(page, 'today-4-proof');
  expect(await findings(page)).toEqual([]);

  // 5 Summary: what was decided, and the request's end.
  await page.locator('[data-action="today-summary"]').click();
  await step(5, 'current');
  await expect(page.getByText('sample-openssl')).toBeVisible();
  await expect(
    page.getByText('Wait recorded for 7 days: The window is next week; no exploit seen.'),
  ).toBeVisible();
  await expect(page.locator('[data-part="today-summary-request"]')).toContainText(
    'Approved by Mei Lin. Installed. Checked again: no patch is missing.',
  );
  await shot(page, 'today-5-summary');

  // A new day starts again at the Inbox.
  await page.locator('[data-action="today-restart"]').click();
  await step(1, 'current');
});
