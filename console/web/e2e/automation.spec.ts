// The Automation and Fleet pages (docs/foundation/M2.md, slice 1), on the mock server: the old card's sample
// record, a filter by state, the detail, and the fleet settings. Parity with the old routes is proven on the
// server in a unit test that is deleted (docs/TESTING.md).
import {
  as,
  expect,
  findings,
  loaded,
  note,
  open,
  row,
  SERVER,
  shot,
  test,
  tickFilter,
  total,
} from './kit.ts';
import { batchPlanText } from '../../../app/src/core/batches.ts';
import type { Page } from '@playwright/test';

/** One labelled value of the old Fleet card's lines: the `dd` under its `dt`. */
const fact = (page: Page, label: string) =>
  page.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');

for (const look of ['light', 'dark'] as const) {
  test(`Automation: the fix types and their record, ${look}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look });
    await open(page, '/automation');
    await expect(total(page)).toHaveText('5 fix types');
    await expect(row(page, 0)).toContainText('Package update, no restart');
    await expect(row(page, 0)).toContainText('Clean record');
    await expect(row(page, 1)).toContainText('Always waits for Approve');
    expect(await findings(page)).toEqual([]);
    await shot(page, `automation-${look}`);
  });
}

test('Automation: a filter by state, and the detail of a type', async ({ page }) => {
  await open(page, '/automation');
  await tickFilter(page, 'state', 'Earning');
  await loaded(page, 5000);
  await expect(total(page)).toHaveText('3 fix types');
  await row(page, 0).getByRole('button').click();
  const detail = page.getByRole('dialog');
  await expect(detail).toContainText('Weekly patches, no restart');
  await expect(detail).toContainText('0 of 5 fixes in a row');
  await expect(detail).toContainText('No scanner runs on sample data.');
});

test('Fleet: the example plan follows the list when a later read has a new batch size', async ({ page }) => {
  // Lab step 6f: the setting row follows the log and can move from 2 to 4, while a plan read once at open stayed at 2.
  let seen = 0;
  await page.route('**/v1/automation/fleet?*', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      data?: { id?: string; batchSize?: number; value?: string }[];
      rev?: string;
    };
    seen += 1;
    if (seen > 1) {
      for (const row of body.data ?? []) {
        if (row.id === 'batch') {
          row.batchSize = 4;
          row.value = '4 servers at a time';
        }
      }
      body.rev = `${body.rev ?? ''}:4`;
    }
    await route.fulfill({ status: response.status(), contentType: 'application/json', json: body });
  });
  await open(page, '/fleet');
  await expect(fact(page, 'Example plan of 8 servers')).toHaveText(`${batchPlanText(8, 2)}.`);
  await expect(row(page, 0)).toContainText('4 servers at a time', { timeout: 15_000 });
  await expect(fact(page, 'Example plan of 8 servers')).toHaveText(`${batchPlanText(8, 4)}.`);
});

test('Fleet: the batch size, the restart window, and the old card’s own words', async ({ page }) => {
  await open(page, '/fleet');
  await expect(total(page)).toHaveText('2 settings');
  await expect(row(page, 0)).toContainText('Batch size');
  await expect(row(page, 0)).toContainText('at a time');
  await expect(row(page, 1)).toContainText('Restart window');
  // Row 63: the old card's example plan for the sample's eight servers, and its window state.
  await expect(fact(page, 'Example plan of 8 servers')).toHaveText(`${batchPlanText(8, 2)}.`);
  await expect(fact(page, 'Restart window')).toHaveText('No window: a restart may start at any time.');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-light');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-dark');
});

// Last in this file: it changes the sample that the tests above read.
test('M5: ops asks to promote, stop and change the batch size; a manager who did not ask approves each', async ({
  page,
  request,
}) => {
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('automation.promote').find((n) => !may('automation.decide').includes(n))!;
  const manager = may('automation.decide').find((n) => n !== ops)!;
  const approve = async (what: string) => {
    await page.goto('/requests');
    await as(page, manager);
    await expect(row(page, 0)).toContainText(what);
    await row(page, 0).getByRole('checkbox').check();
    await page.locator('[data-action="approve"]').click();
    await expect(note(page, 'Approved.')).toBeVisible();
    await expect(row(page, 0)).toContainText('Done');
  };
  const ask = async (button: string) => {
    await page.goto('/automation');
    await as(page, ops);
    await row(page, 0).getByRole('checkbox').check();
    await page.locator(`[data-action="${button}"]`).click();
    await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  };

  await ask('promote');
  await approve('Promote: Package update, no restart');
  await page.goto('/automation');
  await expect(row(page, 0)).toContainText('Runs with no Approve');
  await ask('demote');
  await approve('Stop: Package update, no restart');
  await page.goto('/automation');
  await expect(row(page, 0)).toContainText('Clean record');

  // Row 63: one moment for the window state (10:00 Singapore time), so a window of 12:00 to 14:00 is closed.
  await page.clock.setFixedTime(new Date('2026-11-17T02:00:00Z'));
  await page.goto('/fleet');
  await as(page, ops);
  await page.getByRole('button', { name: 'Ask to change' }).click();
  await page.getByLabel('Batch size (1 to 4 servers)').fill('3');
  await page.getByRole('button', { name: 'Ask for this batch size' }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  await approve('Fleet: batch size');
  await page.goto('/fleet');
  await expect(row(page, 0)).toContainText('3 servers at a time');
  // The example plan follows the saved batch size, and with no window a restart may start at any time.
  await expect(fact(page, 'Example plan of 8 servers')).toHaveText(`${batchPlanText(8, 3)}.`);
  await expect(fact(page, 'Restart window')).toHaveText('No window: a restart may start at any time.');

  // A saved window: at 10:00 the 12:00 to 14:00 window is closed, in the old card's own words.
  await as(page, ops);
  await page.getByRole('button', { name: 'Ask to change' }).click();
  await page.getByLabel('Restart window starts (hour, Singapore time)').fill('12');
  await page.getByLabel('Restart window ends (hour, Singapore time)').fill('14');
  await page.getByRole('button', { name: 'Ask for this window' }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  await approve('Fleet: restart window');
  await page.goto('/fleet');
  await expect(fact(page, 'Restart window')).toHaveText(
    'Closed now: a fix that restarts a server waits until 12:00. A manager can start one anyway, with a reason.',
  );
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-after-change-light');
  await page.getByRole('button', { name: 'Use the dark look' }).click();
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-after-change-dark');
});

// Last in this file too: it promotes the package type again. A manager picks the limit of the promotion (row 42);
// a number that is out of range or not whole is refused, in words, before anything is sent.
test('M5: a manager picks the limit of a promotion; a bad number is refused before it is sent', async ({
  page,
  request,
}) => {
  const meta = (await (await request.get(`${SERVER}/v1/meta`)).json()) as {
    people: { name: string; role: string }[];
    policy: Record<string, string[]>;
  };
  const may = (action: string) =>
    meta.people.filter((p) => meta.policy[action].includes(p.role)).map((p) => p.name);
  const ops = may('automation.promote').find((n) => !may('automation.decide').includes(n))!;
  const manager = may('automation.decide').find((n) => n !== ops)!;
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/v1/automation/commands/promote')) sent.push(r.postData() ?? '');
  });

  await page.goto('/automation');
  await as(page, ops);
  await row(page, 0).getByRole('checkbox').check();
  const limit = page.getByLabel('Servers at most');
  await expect(limit).toHaveValue('2');

  // A number over the most, and a number that is not whole: refused in words, and nothing is sent.
  await limit.fill('11');
  await page.locator('[data-action="promote"]').click();
  await expect(note(page, 'The limit is 1 to 10.')).toBeVisible();
  expect(sent).toEqual([]);
  await limit.fill('2.5');
  await page.locator('[data-action="promote"]').click();
  await expect(note(page, 'The limit is 1 to 10.')).toBeVisible();
  expect(sent).toEqual([]);

  // The chosen limit goes with the ask, and both the line in Requests and the type's row say it.
  await limit.fill('3');
  await page.locator('[data-action="promote"]').click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  expect(JSON.parse(sent.at(-1)!).input).toEqual({ type: 'package', limit: 3 });
  expect(await findings(page)).toEqual([]);
  await shot(page, 'automation-limit-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'automation-limit-dark');
  await page.emulateMedia({ colorScheme: 'light' });

  await page.goto('/requests');
  await as(page, manager);
  await expect(row(page, 0)).toContainText('Promote: Package update, no restart (up to 3 servers)');
  await row(page, 0).getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, 'Approved.')).toBeVisible();
  await page.goto('/automation');
  await row(page, 0).getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toContainText('The limit is up to 3 servers in one run.');
  await page.keyboard.press('Escape');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'automation-limit-after-light');
});
