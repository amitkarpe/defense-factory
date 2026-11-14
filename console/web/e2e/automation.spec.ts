// The Automation and Fleet pages (docs/foundation/M2.md, slice 1), on the mock server: the old card's sample
// record, a filter by state, the detail, and the fleet settings. Parity with the old routes is proven on the
// server, in automation.test.ts.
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

test('Fleet: the batch size and the restart window', async ({ page }) => {
  await open(page, '/fleet');
  await expect(total(page)).toHaveText('2 settings');
  await expect(row(page, 0)).toContainText('Batch size');
  await expect(row(page, 0)).toContainText('at a time');
  await expect(row(page, 1)).toContainText('Restart window');
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-light');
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

  await page.goto('/fleet');
  await as(page, ops);
  await page.getByRole('button', { name: 'Ask to change' }).click();
  await page.getByLabel('Batch size (1 to 4 servers)').fill('3');
  await page.getByRole('button', { name: 'Ask for this batch size' }).click();
  await expect(note(page, 'Asked. A manager who did not ask decides')).toBeVisible();
  await approve('Fleet: batch size');
  await page.goto('/fleet');
  await expect(row(page, 0)).toContainText('3 servers at a time');
  await page.mouse.move(0, 0);
  expect(await findings(page)).toEqual([]);
  await shot(page, 'fleet-after-change-light');
});
