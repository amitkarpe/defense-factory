// Sample memory (#439 slice 2). This test has its own file because the sample log is one for the whole process: a fix
// here changes what a read of the same notice says afterwards, so no other test may share the process.
// Safety rules this test guards: (1) "handled before" is true only when every CVE of the group was fixed, so a CVE that
// was never handled stays open even on the same package and version; (2) the line names the person who decided.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NoticeRow } from '../../../contract/notice.ts';
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from '../../../../app/src/core/samplenotice.ts';
import { PAGE, post, server } from '../../test/app.ts';
import { operationsModule } from '../operations/index.ts';
import { noticeModule } from './index.ts';

test('Sample: after a fix, a second read of the same notice says "handled before" (when, by whom, what happened), and only the open fix is left', async () => {
  const s = server('MOCK', undefined, undefined, [noticeModule(), operationsModule()]);
  let n = 0;
  const send = async (path: string, name: string, body: unknown) => {
    const r = await s.call(
      path,
      {
        ...PAGE,
        'x-df-person': encodeURIComponent(name),
        'idempotency-key': `handled-key-${String(++n).padStart(6, '0')}`,
      },
      post(JSON.stringify(body)),
    );
    return ((await r.json()) as { command: { id: string; result: Record<string, any> } }).command;
  };
  const text = SAMPLE_ADVISORY_CSV;
  const read = async () =>
    (await (
      await s.call('/v1/notice/read', PAGE, post(JSON.stringify({ name: SAMPLE_FILE_NAME, text })))
    ).json()) as NoticeRow;

  // Before any fix: three fixes, nothing handled.
  const before = await read();
  assert.deepEqual(before.fixes.map((f) => f.pkg).sort(), ['curl', 'lodash', 'openssl']);
  assert.equal(before.handled, undefined);

  // Ben records it, Mei approves the two fixes that are not critical, and the run ends.
  const dropped = await send('/v1/operations/commands/notice-drop', 'Ben Tan', {
    input: { name: SAMPLE_FILE_NAME, text },
  });
  const groups = (dropped.result.match.groups as { id: string; critical?: string }[])
    .filter((g) => !g.critical)
    .map((g) => g.id);
  const asked = await send('/v1/operations/commands/fix-run', 'Ben Tan', {
    input: { matchId: dropped.result.matchId, groupIds: groups },
  });
  const ran = await send('/v1/operations/approvals/fix-run', 'Mei Lin', { command: asked.id });
  let run: { state: string };
  do {
    await new Promise((r) => setTimeout(r, 100));
    run = (await (await s.call(`/v1/operations/runs/${ran.result.runId}`)).json()) as { state: string };
  } while (run.state === 'running');

  // The same notice again: the handled fixes are lines of What, with their day, their approver and their end.
  const after = await read();
  assert.deepEqual(
    after.fixes.map((f) => f.pkg),
    ['curl'],
    'only the open fix is left',
  );
  assert.equal(after.handled?.length, 2);
  for (const pkg of ['openssl', 'lodash'])
    assert.match(
      after.handled!.find((l) => l.startsWith(pkg)) ?? '',
      /^\w+ \(CVE-[\d-]+(, CVE-[\d-]+)*\) on \d+ servers?: handled before on \d{4}-\d{2}-\d{2}, by Mei Lin: \d+ of \d+ servers fixed and checked\.$/,
    );
  // The same package and version with one more CVE that was never handled: that group stays open, and is not "handled".
  const withNew = (await (
    await s.call(
      '/v1/notice/read',
      PAGE,
      post(
        JSON.stringify({
          name: SAMPLE_FILE_NAME,
          text: `${text}CVE-2099-0001,openssl,3.0.7,High,A new one\n`,
        }),
      ),
    )
  ).json()) as NoticeRow;
  assert.deepEqual(withNew.fixes.map((f) => f.pkg).sort(), ['curl', 'openssl']);
  assert.equal(withNew.handled?.length, 1, 'only lodash is handled; openssl has a CVE that was never fixed');
  // A record of it again offers (and the page ticks) only what is still open.
  const again = await send('/v1/operations/commands/notice-drop', 'Ben Tan', {
    input: { name: SAMPLE_FILE_NAME, text },
  });
  assert.deepEqual(
    (again.result.match.groups as { id: string }[]).map((g) => g.id),
    ['curl@8.4.0'],
  );
  assert.equal(again.result.match.handled.length, 2);
});
