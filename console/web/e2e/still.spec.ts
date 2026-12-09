// Goal W (#612): "Check again" on the proof of a fix. MOCK, sample data: a sample server never changes, so the check says
// "Holds" and says that it is sample data. It reads only. A line imported from another Mac gets no button.
import { randomUUID } from 'node:crypto';
import { SERVER, as, expect, note, open, personFor, selection, test } from './kit.ts';

const NOTICE = `cve,package,fixed_version,severity,title
CVE-2022-3602,openssl,3.0.11,High,X.509 email address buffer overflow
`;

test('Check again: a proof says it still holds, with the day, and an imported line has no button', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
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
    return (await answer.json()) as {
      command: {
        id: string;
        state: string;
        result: { matchId?: string; match?: { groups?: { id: string; critical?: string }[] } } | null;
      };
    };
  };
  const drop = await send('/v1/operations/commands/notice-drop', 'Ben Tan', {
    input: { name: 'advisory-still.csv', text: NOTICE },
  });
  const matchId = drop.command.result?.matchId;
  const group = drop.command.result?.match?.groups?.[0]?.id;
  expect(matchId && group, 'the notice offers a group').toBeTruthy();
  const asked = await send('/v1/operations/commands/fix-run', 'Ben Tan', {
    input: { matchId, groupIds: [group] },
  });
  expect(asked.command.state).toBe('asked');
  await open(page, '/approvals');
  await as(page, 'Mei Lin');
  const approval = page.locator(`[data-row="fix-run.${asked.command.id}"]`);
  await approval.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();
  await expect(note(page, /fixed|healthy/i).first()).toBeVisible({ timeout: 60_000 });

  const listed = await request.get(`${SERVER}/v1/audit/entries?limit=20`, {
    headers: { 'x-df-console': 'page', 'x-df-person': encodeURIComponent('Ben Tan') },
  });
  const fixes = ((await listed.json()) as { data: { id: string; kind: string; what: string }[] }).data.filter(
    (e) => e.kind === 'approved',
  );
  expect(fixes.length, 'the sample fix is on the Audit list').toBeGreaterThan(0);
  const id = fixes[0].id;

  await open(page, '/audit');
  await as(page, await personFor(request, 'operations.still-check'));
  const line = page.locator(`[role="row"][data-row="${id}"]`);
  await line.getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  await page.locator('[data-action="still-check"]').click();
  await expect(note(page, /Checked\. The proof says what the servers have now/)).toBeVisible();

  await line.click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('Does it still hold?');
  await expect(drawer).toContainText(
    /Holds\. Checked \d{4}-\d{2}-\d{2} \(SGT\) by Ben Tan\. Read only: nothing was changed\./,
  );
});

test('Check again: a line imported from another Mac is evidence and has no button', async ({
  page,
  request,
}) => {
  const line = {
    id: 'imported-still-1',
    at: '2026-11-16T00:07:00.000Z',
    kind: 'approved',
    mode: 'MOCK',
    who: 'Mei Lin',
    what: 'Imported fix',
    outcome: 'Fixed',
    imported: '2026-11-17T00:00:00.000Z',
    proof: {
      plan: { files: ['a.csv'], createdAt: '2026-11-16T00:00:00.000Z', targets: [{ server: 'lab-web-1' }] },
      finishedAt: '2026-11-16T00:05:00.000Z',
      openItems: [],
      results: [
        { server: 'lab-web-1', pkg: 'sudo', status: 'fixed', note: '', fixedVersion: '1', checks: 1 },
      ],
    },
  };
  await page.route(new RegExp(`^${SERVER}/v1/audit/entries(\\?.*)?$`), (route) =>
    route.fulfill({ json: { data: [line], total: 1, rev: 'r1', asOf: line.at } }),
  );
  await open(page, '/audit');
  await as(page, await personFor(request, 'operations.still-check'));
  await page.locator('[role="row"][data-row="imported-still-1"]').getByRole('checkbox').check();
  await expect(selection(page)).toContainText('1 line selected');
  await expect(page.locator('[data-action="export"]')).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('[data-action="still-check"]')).toHaveCount(0);
});
