// Issue #418. The lab's stopped note failed because a check wanted one server order. This runs the real page against a
// bridge-shaped answer whose open row names the later server first. The preflight plays this before any lab call.
// The words it must find are STOPPED_FIX, the same statement the lab checks use.
import { randomUUID } from 'node:crypto';
import { STOPPED_FIX, stoppedFixGaps } from './acceptance.ts';
import { SERVER, as, expect, note, open, test } from './kit.ts';

const FIRST = 'lab-web-1';
const HELD = 'lab-web-2';
// A higher fixed version than the sample notice. An earlier check in this suite may already have
// closed openssl 3.0.7, and a closed group is no longer offered. This one is still open.
const NOTICE = `cve,package,fixed_version,severity,title
CVE-2022-3602,openssl,3.0.9,High,X.509 email address buffer overflow
`;
const GROUP = 'openssl@3.0.9';

test('a stopped fix shows both servers, in whatever order the run listed them', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.route('**/v1/operations/runs/**', (route) =>
    route.fulfill({
      json: {
        state: 'done',
        // Package order, as the lab ledger did: the first open row is the server that was not sent a command.
        results: [
          { server: FIRST, status: 'fixed' },
          { server: HELD, status: 'not-started' },
          { server: FIRST, status: 'needs-person' },
          { server: HELD, status: 'not-started' },
        ],
        proof: { batches: [{ state: 'stopped' }] },
      },
    }),
  );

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
  // A test earlier in the suite may have closed the restart window. This check needs a window that is open.
  const windowAsk = await send('/v1/automation/commands/fleet', 'Ben Tan', { input: { window: null } });
  const windowDone = await send('/v1/automation/approvals/fleet', 'Mei Lin', {
    command: windowAsk.command.id,
  });
  expect(windowDone.command.state, 'the restart window is open').toBe('done');
  const drop = await send('/v1/operations/commands/notice-drop', 'Ben Tan', {
    input: { name: 'advisory-stopped.csv', text: NOTICE },
  });
  const matchId = drop.command.result?.matchId;
  const offered = drop.command.result?.match?.groups?.map((g) => g.id) ?? [];
  expect(matchId, 'the record names its list').toBeTruthy();
  expect(offered, 'the open group is the one this check asks for').toContain(GROUP);
  const asked = await send('/v1/operations/commands/fix-run', 'Ben Tan', {
    input: { matchId, groupIds: [GROUP] },
  });
  expect(asked.command.state).toBe('asked');

  await open(page, '/approvals');
  await as(page, 'Mei Lin');
  const row = page.locator(`[data-row="fix-run.${asked.command.id}"]`);
  await expect(row).toContainText('Fix a notice');
  await row.getByRole('checkbox').check();
  await page.locator('[data-action="approve"]').click();

  const said = note(page, /stopped/i);
  await expect(said.first()).toBeVisible({ timeout: 60_000 });
  expect(stoppedFixGaps(await said.first().innerText(), FIRST, HELD), STOPPED_FIX).toEqual([]);
});
