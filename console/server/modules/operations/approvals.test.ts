// What Approvals lists. Its own file: the sample log is one for the whole process, so a notice that an earlier test
// fixed would come back with no groups left to ask for.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from '../../../../app/src/core/samplenotice.ts';
import { PAGE, post, server } from '../../test/app.ts';
import { operationsModule } from './index.ts';

let n = 0;
const who = (name: string) => ({ 'x-df-person': encodeURIComponent(name) });
const send = (s: ReturnType<typeof server>, path: string, name: string, body: unknown) =>
  s.call(
    path,
    { ...PAGE, ...who(name), 'idempotency-key': `fixes-key-${String(++n).padStart(6, '0')}` },
    post(JSON.stringify(body)),
  );

test('MOCK: Approvals lists the ask to fix, not the record that came before it', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const drop = (await (
    await send(s, '/v1/operations/commands/notice-drop', 'Ben Tan', {
      input: { name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV },
    })
  ).json()) as {
    command: { state: string; result: { matchId: string; match: { groups: { id: string }[] } } };
  };
  assert.equal(drop.command.state, 'done');
  const { matchId, match } = drop.command.result;
  assert.ok(match.groups.length > 0, 'the notice has groups to ask for');
  const ask = (await (
    await send(s, '/v1/operations/commands/fix-run', 'Ben Tan', {
      input: { matchId, groupIds: [match.groups[0]!.id] },
    })
  ).json()) as { command: { state: string } };
  assert.equal(ask.command.state, 'asked');
  const rows = (
    (await (await s.call('/v1/operations/requests', who('Mei Lin'))).json()) as {
      data: { name: string; decidedBy: string }[];
    }
  ).data;
  // A record is not an approval: there is no row "Record and match a notice, asked by Ben, decided by Ben".
  assert.deepEqual(
    rows.map((r) => r.name),
    ['Fix a notice'],
  );
  assert.equal(rows[0]!.decidedBy, '');

  // A scan runs at once for the one who asked: Approvals never lists it as "asked by Ben, decided by Ben".
  const scan = (await (
    await send(s, '/v1/operations/commands/patch-scan', 'Ben Tan', { input: {} })
  ).json()) as {
    command: { state: string };
  };
  assert.notEqual(scan.command.state, 'asked');
  const after = (
    (await (await s.call('/v1/operations/requests', who('Mei Lin'))).json()) as { data: { name: string }[] }
  ).data;
  assert.deepEqual(
    after.map((r) => r.name),
    ['Fix a notice'],
  );
});
