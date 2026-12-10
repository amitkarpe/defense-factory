// The Operations pages (docs/foundation/M4.md), on the mock server: the old cards' sample, read only.
// The equality with the old cards was proven by a server unit test, deleted in the test cleanup (docs/TESTING.md).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { hh, WINDOW_CLOSED, windowText } from '../../../app/src/core/fleet.ts';
import { as, expect, findings, LIST, note, row, SERVER, shot, test, walkAsReader } from './kit.ts';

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
    // The tile names itself, so a lab spec can read one card's own number (Goal 41, M3: the old page's test ids).
    await expect(page.locator('[data-fact="Servers behind"]')).toContainText('2 of 2');
    const servers = page.getByRole('region', { name: 'Servers' });
    await expect(servers.getByText('10 patches missing · 6 security')).toBeVisible();
    const missing = page.getByRole('region', { name: 'Missing patches' });
    await expect(missing.getByText('sample-openssl 3.0.9-1')).toBeVisible();
    // Goal G M1 (#545): the CISA list and EPSS on each patch row (MOCK shows invented fixture numbers).
    await expect(missing).toContainText('On the CISA list since 12 Oct 2026 · EPSS 58%');
    // Goal G M2 (#545): a call on every row with its reason, the age of the evidence, the limits, and a filter by call.
    await expect(missing).toContainText('Patch now: SAMPLE-CVE');
    await expect(page.getByTestId('call-note')).toContainText(
      'CISA list 2026.11.19 read 21 Nov 2026 22:30 UTC',
    );
    await expect(page.getByTestId('call-note')).toContainText('Network exposure not assessed');
    await expect(page.getByTestId('call-note')).toContainText('not deferred or resolved');
    await expect(missing).toContainText('Defer for now: Not on the CISA list');
    await expect(missing).toContainText('Review within 7 days');
    // The derived restart rows are not findings: the counts stay 10 in all and 2 for Patch now.
    await expect(page.locator('[data-call-filter="all"]')).toContainText('All 10');
    await expect(page.locator('[data-call-filter="patch-now"]')).toContainText('Patch now 2');
    await page.locator('[data-call-filter="defer"]').click();
    await expect(missing.getByText('sample-sudo 1.9.15-1')).toBeVisible();
    await expect(missing.getByText('sample-kernel 6.1.50-2')).toHaveCount(0);
    // The restart groups come from the Patch-now rows only: under the Defer filter they are hidden, under Patch now they stay.
    await expect(page.getByRole('region', { name: 'Proposed restart groups' })).not.toContainText('Group 1');
    await page.locator('[data-call-filter="patch-now"]').click();
    await expect(page.getByRole('region', { name: 'Proposed restart groups' })).toContainText('Group 1');
    await page.locator('[data-call-filter="all"]').click();
    await expect(missing.getByText('sample-kernel 6.1.50-2')).toBeVisible();
    // Goal G M3 (#545): the Patch-now rows grouped by place and restart need; a plan, not measured downtime saved.
    const groups = page.getByRole('region', { name: 'Proposed restart groups' });
    await expect(groups).toContainText('2 servers, 1 proposed restart group');
    await expect(groups).toContainText('sample-lab · sample-region');
    await expect(groups).toContainText('Restart needed');
    await expect(groups).toContainText('sample-kernel 6.1.50-2');
    await expect(groups).toContainText('sample-openssl 3.0.9-1');
    await expect(groups).toContainText('No deadline recorded');
    await expect(groups).toContainText('not measured downtime saved');
    // A reader sees no button: the commands are for ops and managers (M5).
    await expect(page.getByRole('main').getByRole('button', { name: /scan|install|approve/i })).toHaveCount(
      0,
    );
    expect(await findings(page)).toEqual([]);
    await shot(page, `patching-${look}`);
    await groups.scrollIntoViewIfNeeded();
    await shot(page, `patching-groups-${look}`);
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
  // A reader sees no button: checks and changes are for ops and managers (M5).
  await expect(page.getByRole('main').getByRole('button', { name: /check|fix|approve/i })).toHaveCount(0);
  // And no tick box: a person who cannot ask chooses nothing (row 41).
  await expect(page.getByRole('main').getByRole('checkbox')).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'rules-light');
});

// Row 41 (Goal 42, slice 4.1): the fixes on offer have a tick box, as the old card's had. Only the ticked ones are asked.
test('Rules: a person ticks the fixes to ask for, and the ask covers only those', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  // One who may ask for a rule fix but not decide it.
  const ops = may('operations.rule-fix').find((n) => !may('operations.decide').includes(n))!;
  // The ask is caught before it reaches the sample (whose fixes move on after one): the page still says "Asked".
  const sent: { set: string; fixes: string[] }[] = [];
  await page.route('**/v1/operations/commands/rule-fix', async (route) => {
    sent.push((route.request().postDataJSON() as { input: { set: string; fixes: string[] } }).input);
    await route.fulfill({ json: { command: { state: 'asked', result: { pendingId: 'sample-ask' } } } });
  });
  await page.goto('/rules');
  await as(page, ops);
  const offers = page.getByRole('region', { name: 'Fixes on offer' });
  const inbound = offers.getByRole('listitem').filter({ hasText: 'open to the whole internet' });
  const stack = offers.getByRole('listitem').filter({ hasText: 'termination protection' });
  const monitor = offers.getByRole('listitem').filter({ hasText: 'detailed monitoring' });
  const boxes = offers.getByRole('checkbox');
  const ask = page.locator('[data-action="rule-fix"]');
  // One tick box for each fix on offer, ticked as the card of the old page had it: the one that costs money is not ticked.
  // The list draws after the person is chosen. A count taken before that is zero, and the check then fails.
  await expect(offers.getByRole('listitem').first()).toBeVisible();
  const offersInCard = await offers.getByRole('listitem').count();
  await expect(boxes).toHaveCount(offersInCard);
  await expect(inbound.getByRole('checkbox')).toBeChecked();
  await expect(stack.getByRole('checkbox')).toBeChecked();
  await expect(monitor.getByRole('checkbox')).not.toBeChecked();
  await expect(ask).toHaveText('Ask to fix 6 findings');
  // Ticking the third adds its two targets: one count, the changes on the named resources.
  await monitor.getByRole('checkbox').check();
  await expect(ask).toHaveText('Ask to fix 8 findings');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await page.mouse.move(0, 0);
  await shot(page, 'rules-ticks-dark');
  await page.getByRole('button', { name: 'Use the light look' }).click();
  await page.mouse.move(0, 0);
  await shot(page, 'rules-ticks-light');
  // Unticking every fix leaves nothing to ask: the button stays and is disabled.
  for (const box of await boxes.all()) await box.uncheck();
  await expect(ask).toBeDisabled();
  await expect(boxes).toHaveCount(offersInCard);
  // The third alone: the ask sends that fix only, as the server takes any subset of the list.
  await monitor.getByRole('checkbox').check();
  await expect(ask).toHaveText('Ask to fix 2 findings');
  await ask.click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0].fixes).toEqual(['monitor-server']);
  expect(sent[0].set).not.toBe('');
  // A reload goes back to the card's own ticks.
  await page.reload();
  await expect(inbound.getByRole('checkbox')).toBeChecked();
  await expect(monitor.getByRole('checkbox')).not.toBeChecked();
  await expect(ask).toHaveText('Ask to fix 6 findings');
  expect(await findings(page)).toEqual([]);
});

// Issue #494, item 3: the card is held back and the page says it is loading in one plain line; the card replaces it.
test('Rules: the page says it is loading while the card is read', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route('**/v1/operations/rules', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as object;
    await held;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/rules');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rules');
  await expect(page.getByText('Loading', { exact: true })).toBeVisible();
  release();
  await expect(page.getByText('Loading', { exact: true })).toBeHidden();
  await expect(page.getByText('Failed findings', { exact: true })).toBeVisible();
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
  const banner = page.getByText('Work is running. This page follows it to its end.');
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
  await expect(page.getByText('Work is running. This page follows it to its end.')).toBeVisible();
  await expect(page.getByText('Rules could not be read')).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Failed findings', { exact: true })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText('Work is running. This page follows it to its end.')).toBeHidden();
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
  await expect(page.getByRole('main').getByRole('button', { name: /check|delete|approve/i })).toHaveCount(0);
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
  // Goal E (#533, M1): two images read from Inspector's answer. One has no finding (one source); one is not finished: never "none".
  await expect(images.getByRole('listitem').filter({ hasText: 'sample-c-inspector' })).toContainText(
    'Inspector found none: one source',
  );
  await expect(images.getByRole('listitem').filter({ hasText: 'sample-d-pending' })).toContainText(
    'Could not be scanned',
  );
  await expect(page.getByRole('main')).toContainText('Trivy and Amazon Inspector read the images of');
  await expect(page.getByRole('region', { name: 'What a rebuild would do' })).toContainText('sample-a-old →');
  // Goal E (#533, M2): one proposed fix per image, and the verdict on two candidates by the fixed rule. Text only: no button.
  await expect(page.getByRole('region', { name: 'Proposed fix, one per image' })).toContainText(
    'sample-a-old',
  );
  const cands = page.getByRole('region', { name: 'Candidates: before and after' });
  await expect(cands.getByRole('listitem').filter({ hasText: 'sample-a-old-on-2023' })).toContainText(
    'Better',
  );
  await expect(cands.getByRole('listitem').filter({ hasText: 'sample-a-old-fix-5a3c1e9d' })).toContainText(
    'Not better',
  );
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

// Last in this file: it changes the sample that the tests above read.
test('M5: ops checks and asks (patching, image, costs, functions); a manager who did not ask approves; the page follows the work', async ({
  page,
  request,
}) => {
  // It takes 1.2 min on the Mac and more on a slower Linux box (Issue #434): the budget is 3 min.
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  // One who may ask but not decide, and one who may decide.
  const ops = may('operations.patch-install').find((n) => !may('operations.decide').includes(n))!;
  const manager = may('operations.decide').find((n) => n !== ops)!;
  const running = () => page.getByText('Work is running. This page follows it to its end.');

  await page.goto('/patching');
  await as(page, ops);
  await page.getByRole('button', { name: 'Scan now' }).click();
  await expect(note(page, 'Scan started.')).toBeVisible();
  await expect(running()).toBeVisible();
  await expect(running()).toBeHidden({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Ask to install', exact: true }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();

  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Install the missing patches');
  await expect(row(page, 0)).toContainText('Waits for a second person');
  // The one who asked cannot decide: ops has no Approve button at all.
  await expect(page.locator('[data-action="approve"]')).toHaveCount(0);
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'Approved.')).toBeVisible();
  await expect(row(page, 0)).toContainText('Started on the bridge');
  // The scan checks the page at rest: a hovered button has its own look (#245).
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'approvals-light');

  // Goal N: what was just done is the newest line of the Audit log, with the names of the people, not buried under the sample lines.
  await page.goto('/audit');
  await expect(row(page, 0)).toContainText(manager);
  await expect(row(page, 0)).toContainText(`Asked by ${ops}. Approved by ${manager}.`);
  await shot(page, 'audit-newest-light');

  await page.goto('/patching');
  // Wait for the end itself: "not running" is also true before the page has read its card.
  await expect(page.getByText('0 of 2')).toBeVisible({ timeout: 20_000 });
  await expect(running()).toBeHidden();
  await shot(page, 'patching-after-install-light');

  // Slice 2: the servers are patched now, so this month's image can be made, with the same second look.
  await page.goto('/images');
  await as(page, ops);
  await page.getByRole('button', { name: 'Ask to make this month’s image' }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Make this month’s image');
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'Approved.')).toBeVisible();
  await page.goto('/images');
  await expect(running()).toBeVisible();
  // The page follows the job to its end; then the new image has work: replace both servers.
  await expect(page.getByRole('button', { name: 'Ask to replace 2 servers' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(running()).toBeHidden();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'images-after-make-light');

  // Slice 3: a check runs at once for the one who asks; a tidy-up waits for a manager.
  await page.goto('/rules');
  await as(page, ops);
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(note(page, 'Check started.')).toBeVisible();
  // The sample runs one job at a time, as the old cards did: follow the check to its end first.
  await expect(running()).toBeVisible();
  await expect(running()).toBeHidden({ timeout: 20_000 });
  await page.goto('/costs');
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(note(page, 'Checked.')).toBeVisible();
  await page.getByRole('button', { name: /^Ask to delete 2 leftovers, save USD 3.40 a month$/ }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Delete leftovers');
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'Approved.')).toBeVisible();
  await page.goto('/costs');
  await expect(page.getByText('None. This project left nothing behind.')).toBeVisible({ timeout: 20_000 });

  // Slice 4: a function check runs at once; after it, the fix is on offer (it waits for a manager, as above).
  await page.goto('/functions');
  await as(page, ops);
  // A job that ends with an error says so (#269): the bridge's words, not a page that only stops following.
  const jobs = '**/v1/operations/functions/jobs/**';
  await page.route(jobs, (route) =>
    route.fulfill({ json: { state: 'done', error: 'OSV does not answer.' } }),
  );
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(note(page, 'Check started.')).toBeVisible();
  await expect(note(page, 'The work did not complete: OSV does not answer.')).toBeVisible({
    timeout: 20_000,
  });
  await page.unroute(jobs);
  await expect(page.getByRole('button', { name: /^Ask to fix \d+ functions?$/ })).toBeVisible({
    timeout: 20_000,
  });
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'functions-after-check-light');
});

// One rule gives the critical fix's first row its words and its colour (Codex P2 on #454, second strike): a declined
// fix reads "Declined" in amber, also after a later second approval is refused (Goal O, #592).
// This test runs before the one that really fixes the example: that fix changes the sample servers for later tests.
test('M5: a declined critical fix: the first row says "Declined", and a later second approval starts nothing', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('operations.fix-run').find((n) => !may('operations.decide').includes(n))!;
  const manager = may('operations.decide').find((n) => n !== ops)!;
  const second = may('operations.decide').find((n) => n !== ops && n !== manager)!;
  const send = async (path: string, name: string, body: unknown) => {
    const answer = await request.post(`${SERVER}${path}`, {
      headers: {
        'x-df-console': 'page',
        'x-df-person': encodeURIComponent(name),
        'content-type': 'application/json',
        'idempotency-key': randomUUID().replaceAll('-', ''),
      },
      data: body,
    });
    return {
      status: answer.status(),
      body: (await answer.json()) as { command?: { id: string; state: string } },
    };
  };

  // A critical fix, asked and first-approved: its first row waits (warn), it does not look finished.
  await page.goto('/notice');
  await as(page, ops);
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  await drawer.getByRole('button', { name: 'Ask to fix 3 groups' }).click();
  await expect(note(page, 'a critical fix then needs a second manager')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/approvals');
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(row(page, 0)).toContainText('Waits for a second manager');
  await expect(row(page, 0).locator('[data-part="badge"]')).toHaveAttribute('data-badge-tone', 'warn');

  // The pending approval is dropped (a declined critical fix), so a second approval of it cannot start anything.
  const listed = (await (
    await request.get(`${SERVER}/v1/operations/requests`, {
      headers: { 'x-df-console': 'page', 'x-df-person': encodeURIComponent(manager) },
    })
  ).json()) as { data: { id: string; pendingId?: string }[] };
  const rows = listed.data;
  const waiting = rows.find((r) => r.pendingId);
  const pendingId = waiting?.pendingId;
  expect(pendingId, 'the waiting fix has a pending id').toBeTruthy();
  const decline = await send('/v1/operations/commands/fix-decline-second', ops, {
    input: { pendingId, reason: 'The fix is not wanted' },
  });
  expect(decline.status).toBe(200);
  expect(
    (await send('/v1/operations/approvals/fix-decline-second', second, { command: decline.body.command!.id }))
      .status,
  ).toBe(200);
  const asked = await send('/v1/operations/commands/fix-second', ops, { input: { pendingId } });
  expect(asked.status).toBe(200);
  const decided = await send('/v1/operations/approvals/fix-second', second, {
    command: asked.body.command!.id,
  });
  expect(decided.body.command?.state, 'the second approval did not start the fix').toBe('failed');

  // The first row follows the decline (Goal O, #592): it no longer waits, and the later refused try does not hide it.
  await page.reload();
  await as(page, manager);
  const firstRow = page.locator(`[data-row="${waiting!.id}"]`);
  await expect(firstRow).toContainText('Declined');
  await expect(firstRow.locator('[data-part="badge"]')).toHaveAttribute('data-badge-tone', 'warn');
  await expect(firstRow).not.toContainText('Started on the bridge');
});

// G42 slice 4.4 (Issue #406, ADR 0010): a restart approval outside the window says the window words, and its reason
// is the manager's, written on the approval itself. The page reads the window and the request from the server.

// Slice 5: a notice is fixed from the console. Its critical fix needs a second approval before anything runs.
test('M5: a notice is recorded and fixed; the critical fix waits for a second approval, then runs', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('operations.fix-run').find((n) => !may('operations.decide').includes(n))!;
  const manager = may('operations.decide').find((n) => n !== ops)!;
  // The bridge's rule: a critical fix's second approval is by another manager (Codex P1 on #270).
  const second = may('operations.decide').find((n) => n !== ops && n !== manager)!;

  await page.goto('/notice');
  await as(page, ops);
  await page.getByRole('button', { name: 'Read a notice' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use the example' }).click();
  await drawer.getByRole('button', { name: 'Read', exact: true }).click();
  await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
  await expect(note(page, 'Recorded.')).toBeVisible();
  await drawer.getByRole('button', { name: 'Ask to fix 3 groups' }).click();
  await expect(note(page, 'a critical fix then needs a second manager')).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'notice-fix-asked-light');
  await page.keyboard.press('Escape');

  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Fix a notice');
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'A critical fix: nothing runs until a second manager approves.')).toBeVisible();
  await expect(row(page, 0)).toContainText('Waits for a second manager');

  // The one who asked asks for the second approval; the manager decides it, and the run starts.
  await as(page, ops);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="second"]').click();
  await expect(note(page, 'Asked. A manager who did not approve it first decides')).toBeVisible();
  await expect(row(page, 0)).toContainText('Second approval of a critical fix');
  // The manager who gave the first approval is refused before any change: the request stays asked for the other one.
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve-outside"]').click();
  const again = page.getByRole('dialog');
  await again
    .getByLabel('Your reason to restart outside the maintenance window')
    .fill('Trying to approve twice');
  await again.getByRole('button', { name: 'Approve outside the window' }).click();
  await expect(
    note(page, 'The manager who gave the first approval cannot give the second one.'),
  ).toBeVisible();
  await expect(row(page, 0)).toContainText('Waits for a second person');
  if (await again.isVisible()) await page.keyboard.press('Escape');
  // The second manager approves with their own reason to restart outside the window (#264): a drawer asks for it.
  await as(page, second);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve-outside"]').click();
  const reason = page.getByRole('dialog');
  await reason
    .getByLabel('Your reason to restart outside the maintenance window')
    .fill('The patch cannot wait');
  await reason.getByRole('button', { name: 'Approve outside the window' }).click();
  // The page follows the run to its end, and says it only when every server is fixed and healthy (PR #270).
  await expect(note(page, 'Approved. The fix runs; this page follows it')).toBeVisible();
  await expect(note(page, /The fix ran: \d+ servers? fixed and healthy\./)).toBeVisible({ timeout: 60_000 });
  await expect(row(page, 0)).toContainText('Started on the bridge');
  // The first row follows its second approval to the end; it does not keep saying it waits.
  await expect(row(page, 1)).toContainText('Fix a notice');
  await expect(row(page, 1)).toContainText('Started on the bridge');
  // One rule gives the first row its words and its colour: a started fix is green (ok), not only worded as started.
  await expect(row(page, 1).locator('[data-part="badge"]')).toHaveAttribute('data-badge-tone', 'ok');
  // A finished fix is not asked about again: the toolbar offers no second approval for its ticked row (Codex P2 on #454).
  await as(page, manager);
  await row(page, 1).getByRole('checkbox').check();
  await expect(page.locator('[data-action="second"]')).toHaveCount(0);
  await expect(row(page, 1)).toContainText('Started on the bridge');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'approvals-critical-light');
});

// Issue #506, item 3: an approval's detail says what the request does in plain words. The raw key of the command
// ("notice:decline", "notice:fix 2 groups") said nothing to a person: cycle 11 saw it, and cycle 12 saw it again.
test('M5: an approval of a notice says what it does in plain words, not the raw key', async ({ page }) => {
  // A notice of its own, with a CVE number of its own: the sample keeps what an earlier test fixed, and this test must
  // not depend on that. One group, no restart: the ask covers it.
  const NOTICE = 'cve,package,fixed_version,severity,title\nCVE-2026-10001,curl,8.6.0,High,a curl flaw\n';
  const read = async () => {
    await page.goto('/notice');
    await page.getByRole('button', { name: 'Read a notice' }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('The notice').fill(NOTICE);
    await drawer.getByRole('button', { name: 'Read', exact: true }).click();
    await expect(drawer.getByRole('button', { name: 'Record it to fix it' })).toBeVisible();
    await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
    await expect(note(page, 'Recorded.')).toBeVisible();
    return drawer;
  };

  await page.goto('/notice');
  await as(page, 'Ben Tan');
  const drawer = await read();
  await drawer.getByRole('button', { name: 'Ask to fix 1 group' }).click();
  await expect(note(page, 'Asked.')).toBeVisible();
  await page.keyboard.press('Escape');

  // The row asks for a fix, and the detail says how many groups in plain words.
  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Fix a notice');
  await row(page, 0).getByRole('button', { name: 'Fix a notice' }).click();
  const fix = page.getByRole('dialog');
  await expect(fix).toContainText('What');
  await expect(fix).toContainText('Fix, 1 group');
  await expect(fix).not.toContainText('notice:');
  await page.keyboard.press('Escape');
  await expect(fix).toBeHidden();

  // A decline of the whole notice: its own words, and no raw key.
  const again = await read();
  await again.getByRole('button', { name: 'Ask to decline' }).click();
  await expect(note(page, 'Asked to decline.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Decline a fix');
  await row(page, 0).getByRole('button', { name: 'Decline a fix' }).click();
  await expect(page.getByRole('dialog')).toContainText('Decline a notice');
  await expect(page.getByRole('dialog')).not.toContainText('notice:');
});

test('MOCK: a restart approval outside the window says its words and needs the manager’s reason', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('operations.patch-install').find((n) => !may('operations.decide').includes(n))!;
  const manager = may('operations.decide').find((n) => n !== ops)!;
  const send = async (path: string, name: string, body: unknown) => {
    const answer = await request.post(`${SERVER}${path}`, {
      headers: {
        'x-df-console': 'page',
        'x-df-person': encodeURIComponent(name),
        'content-type': 'application/json',
        'idempotency-key': randomUUID().replaceAll('-', ''),
      },
      data: body,
    });
    expect(answer.status(), path).toBe(200);
    return (await answer.json()) as { command: { id: string; state: string; result: unknown } };
  };
  const askInstall = async (restart: boolean) =>
    (await send('/v1/operations/commands/patch-install', ops, { input: { set: 'sample set', restart } }))
      .command.id;
  const rowFor = (command: string) => page.locator(`[data-row="patch-install.${command}"]`);
  const name = 'Install the missing patches';

  // This test owns the window: a suite before it may have left one. No window is open at any time.
  const clear = await send('/v1/automation/commands/fleet', ops, { input: { window: null } });
  const cleared = await send('/v1/automation/approvals/fleet', manager, { command: clear.command.id });
  expect(cleared.command.state, 'the window is cleared').toBe('done');

  // The window is open: a restart approval is the plain one, with no extra words and no field.
  const first = await askInstall(true);
  await page.goto('/approvals');
  await as(page, manager);
  await expect(rowFor(first)).toContainText(name);
  await rowFor(first).getByRole('button', { name }).click();
  const plain = page.getByRole('dialog');
  await expect(plain.getByText('Restart window')).toHaveCount(0);
  await expect(plain.getByText(WINDOW_CLOSED)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await rowFor(first).getByRole('checkbox').check();
  await expect(page.locator('[data-action="approve"]')).toBeVisible();
  await expect(page.locator('[data-action="approve-window"]')).toHaveCount(0);
  await expect(page.locator('[data-action="approve-outside"]')).toHaveCount(0);

  // Close the window now, with a window that does not include this hour in Singapore time.
  const start = (new Date(Date.now() + 8 * 3600_000).getUTCHours() + 1) % 24;
  const end = (start + 1) % 24;
  const asked = await send('/v1/automation/commands/fleet', ops, { input: { window: { start, end } } });
  const fleetDone = await send('/v1/automation/approvals/fleet', manager, {
    command: asked.command.id,
  });
  expect(fleetDone.command.state, 'the fleet window is approved').toBe('done');
  const fleet = (await (
    await request.get(`${SERVER}/v1/automation/fleet`, {
      headers: { 'x-df-console': 'page', 'x-df-person': encodeURIComponent(manager) },
    })
  ).json()) as { data: { id: string; window: unknown }[] };
  expect(fleet.data.find((r) => r.id === 'window')?.window, 'the Fleet list has the window').toEqual({
    start,
    end,
  });
  const gate = `${WINDOW_CLOSED} The window is ${windowText({ start, end })}; it opens at ${hh(start)}. A manager can start it now with a reason.`;
  const saved = (await (
    await request.get(`${SERVER}/v1/operations/requests`, {
      headers: { 'x-df-console': 'page', 'x-df-person': encodeURIComponent(manager) },
    })
  ).json()) as { data: { id: string; window: unknown; restart?: boolean }[] };
  const savedRow = saved.data.find((r) => r.id === `patch-install.${first}`)!;
  expect(savedRow.window, 'the approval GET carries the saved window').toEqual({ start, end });
  expect(savedRow.restart, 'the approval GET says it restarts').toBe(true);

  // Ben asked: he sees the words, and has no field and no Approve.
  await as(page, ops);
  await expect(rowFor(first)).toBeVisible();
  await rowFor(first).getByRole('button', { name }).click();
  const ben = page.getByRole('dialog');
  await expect(ben.getByText(gate, { exact: true })).toBeVisible();
  await expect(page.locator('[data-action="approve"]')).toHaveCount(0);
  await expect(page.locator('[data-action="approve-window"]')).toHaveCount(0);
  await expect(page.getByLabel('Reason to start now')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await shot(page, 'approvals-window-closed-light');
  await page.keyboard.press('Escape');

  // Mei, who did not ask, sees the same words and must write the reason. Empty keeps Approve off.
  await as(page, manager);
  await expect(rowFor(first)).toBeVisible();
  await rowFor(first).getByRole('button', { name }).click();
  const mei = page.getByRole('dialog');
  await expect(mei.getByText(gate, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  await rowFor(first).getByRole('button', { name }).click();
  await expect(page.getByRole('dialog').getByText(gate, { exact: true })).toBeVisible();
  await page.mouse.move(0, 0);
  await shot(page, 'approvals-window-closed-dark');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Use the light look' }).click();
  await rowFor(first).getByRole('checkbox').check();
  await expect(page.locator('[data-action="approve-window"]')).toBeVisible();
  await expect(page.locator('[data-action="approve"]')).toHaveCount(0);
  await page.locator('[data-action="approve-window"]').click();
  const reason = page.getByRole('dialog');
  await expect(reason.getByLabel('Reason to start now')).toBeVisible();
  const go = reason.getByRole('button', { name: 'Approve', exact: true });
  await expect(go).toBeDisabled();
  await expect(reason.getByText('Write the reason: Approve is off until you do.')).toBeVisible();
  await reason.getByLabel('Reason to start now').fill('The patch cannot wait');
  await expect(go).toBeEnabled();
  // The page's own call is caught: the page sends the manager's reason as `windowReason`, and nothing runs here.
  let sent: unknown;
  await page.route('**/v1/operations/approvals/patch-install', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: { command: { state: 'done', result: { jobId: 'sample-job' } } } });
  });
  await go.click();
  await expect(note(page, 'Approved. The work started')).toBeVisible();
  expect((sent as { decision?: { windowReason?: string } }).decision?.windowReason).toBe(
    'The patch cannot wait',
  );
  await page.unroute('**/v1/operations/approvals/patch-install');

  // An install that does not restart shows nothing extra, even with the window closed.
  await page.waitForTimeout(20);
  const plainRequest = await askInstall(false);
  await page.goto('/approvals');
  await as(page, manager);
  await expect(rowFor(plainRequest)).toContainText(name);
  await rowFor(plainRequest).getByRole('button', { name }).click();
  const noRestart = page.getByRole('dialog');
  await expect(noRestart.getByText(gate, { exact: true })).toHaveCount(0);
  await expect(noRestart.getByText('Restart window')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await rowFor(plainRequest).getByRole('checkbox').check();
  await expect(page.locator('[data-action="approve"]')).toBeVisible();
  await expect(page.locator('[data-action="approve-window"]')).toHaveCount(0);
  await expect(page.locator('[data-action="approve-outside"]')).toHaveCount(0);
  expect(await findings(page)).toEqual([]);
});

test('the AI path writes nothing: a reader on every console route sees no path, no raw error, and no write is accepted', async ({
  request,
}) => {
  const before = (await (await request.get(`${LIST}?limit=1`)).json()) as { total: number; rev: string };
  const audit = async () =>
    ((await (await request.get(`${SERVER}/v1/audit/entries?limit=1`)).json()) as { total: number }).total;
  const lines = await audit();
  const walked = await walkAsReader(request, 'the sample');
  // The route list is read: 41 GET and 86 writes today; a list that shrinks to nothing proves nothing.
  expect(walked.gets).toBeGreaterThan(30);
  expect(walked.writes).toBeGreaterThan(80);
  // The eight POSTs that only read (a notice read, match, mail read, scan and AI explain, an audit export, an estate compare, a change
  // of a watched server, which is refused) are walked too.
  expect(walked.readPosts).toBe(8);
  // Nothing was written: the lines and the audit are as they were.
  const after = (await (await request.get(`${LIST}?limit=1`)).json()) as { total: number; rev: string };
  expect({ total: after.total, rev: after.rev }).toEqual({ total: before.total, rev: before.rev });
  expect(await audit()).toBe(lines);
});

// The pictures of Goal E milestone 1 (#533): MOCK, fake data, light and dark; written only when DF_CONSOLE_SHOTS is set.
for (const look of ['light', 'dark'] as const) {
  test(`Containers (SAMPLE): images read by Trivy and by Inspector, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/containers');
    await expect(page.getByRole('region', { name: 'Images' }).getByRole('listitem')).toHaveCount(4);
    await shot(page, `goal-e-m1-containers-${look}`);
  });
}

// The pictures of Goal E milestone 2 (#533): MOCK; one better and one not-better candidate, light and dark.
for (const look of ['light', 'dark'] as const) {
  test(`Containers (SAMPLE): proposed fixes and the before/after verdict, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await page.setViewportSize({ width: 1440, height: 1300 });
    await page.goto('/containers');
    await expect(page.getByRole('region', { name: 'Candidates: before and after' })).toBeVisible();
    await shot(page, `goal-e-m2-candidates-${look}`);
  });
}

// Goal E milestone 3 (#533): one who may ask asks for the proposed Dockerfile change; a manager who did not ask approves; the result is ONE text file in a DF-owned folder.
// Nothing is pushed and no pull request is opened: the fake `aws`, `gh` and `git` of the CI run count no call (DF_FAKE_CALLS names their folder; a run by hand has none).
test('Goal E M3: an approved proposal becomes a text file in the DF-owned folder, and nothing is pushed', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('operations.container-propose').find((n) => !may('operations.decide').includes(n))!;
  const manager = may('operations.decide').find((n) => n !== ops)!;
  const folder = join(process.env.DF_CONSOLE_DIR!, 'proposals');
  expect(existsSync(folder)).toBe(false);

  await page.goto('/containers');
  await as(page, ops);
  await page.getByRole('button', { name: 'Ask for 1 proposed Dockerfile change as a file' }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  // Asking writes nothing.
  expect(existsSync(folder)).toBe(false);

  await page.goto('/approvals');
  await expect(row(page, 0)).toContainText('Write proposed Dockerfile changes as files');
  await expect(page.locator('[data-action="approve"]')).toHaveCount(0);
  await as(page, manager);
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'Approved.')).toBeVisible();

  // The result: one file, inside the folder, that says nobody pushed.
  const files = readdirSync(folder);
  expect(files).toEqual(['sample-lab-images__sample-a-old__base-bump.md']);
  const text = readFileSync(join(folder, files[0]), 'utf8');
  expect(text).toContain('SAMPLE data: invented');
  expect(text).toContain('did NOT push this');
  expect(text).toContain('sample-df-candidates:sample-a-old-on-');

  // Nothing was pushed and no pull request was opened: the fake aws, gh and git of the CI run count no call.
  const fake = process.env.DF_FAKE_CALLS;
  if (fake)
    for (const f of ['calls', 'calls-gh', 'calls-git']) expect(existsSync(join(fake, f)), f).toBe(false);

  // The picture: the Containers card after the approval (the ledger line itself is proven by the bridge test).
  await page.goto('/containers');
  await expect(page.getByText('Candidates: before and after')).toBeVisible();
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'goal-e-m3-containers-light');
});
