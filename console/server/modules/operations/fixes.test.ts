// The fix run of a notice (docs/foundation/M5.md, slice 5). MOCK: the old page's sample backend does the work.
// LIVE: the one bridge route of the closed list, with the session of the person who decided.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from '../../../../app/src/core/samplenotice.ts';
import { makeExport } from '../../../../app/src/core/transfer.ts';
import { FILES_TOO_LARGE } from '../../../contract/notice.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { HIDDEN_ERROR, operationsModule } from './index.ts';

type Command = { id: string; state: string; target?: string; result: Record<string, unknown> | null };
let n = 0;
const key = () => `fixes-key-${String(++n).padStart(6, '0')}`;
const sender =
  (s: ReturnType<typeof server>, who: (name: string) => Record<string, string>) =>
  async (path: string, name: string, body: unknown) => {
    const r = await s.call(
      path,
      { ...PAGE, ...who(name), 'idempotency-key': key() },
      post(JSON.stringify(body)),
    );
    return { status: r.status, command: ((await r.json()) as { command?: Command }).command };
  };
const NOTICE = { name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV };

test('MOCK: a record of several files is one notice that names each file', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name) => ({ 'x-df-person': encodeURIComponent(name) }));
  const files = [
    {
      name: 'first.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n',
    },
    {
      name: 'second.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n',
    },
    {
      name: 'third.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2021-23337,lodash,4.17.21,High\n',
    },
  ];
  const drop = await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: { files } });
  assert.equal(drop.command?.state, 'done', JSON.stringify(drop));
  const result = drop.command!.result as {
    files: string[];
    itemCount: number;
    match: { groups: { id: string }[] };
  };
  // The one record names every file, counts every row, and keeps the groups of all of them for the ask.
  assert.deepEqual(result.files, ['first.csv', 'second.csv', 'third.csv']);
  assert.equal(result.itemCount, 3);
  assert.deepEqual(result.match.groups.map((g) => g.id).sort(), [
    'curl@8.4.0',
    'lodash@4.17.21',
    'openssl@3.0.7',
  ]);
  // The old one-file shape still records as it did.
  const one = await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: NOTICE });
  assert.equal(one.command?.state, 'done', JSON.stringify(one));
  assert.deepEqual((one.command!.result as { files: string[] }).files, [NOTICE.name]);
});

test('MOCK: record a notice, then fix it with the second look; a critical fix needs a second approval first', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name) => ({ 'x-df-person': encodeURIComponent(name) }));
  /** Ben asks, Mei decides (or another manager). */
  const decide = async (name: string, input: unknown, manager = 'Mei Lin') => {
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(asked.command?.state, 'asked', `${name}: ${JSON.stringify(asked)}`);
    assert.equal(
      (await send(`/v1/operations/approvals/${name}`, 'Ben Tan', { command: asked.command!.id })).status,
      403,
    );
    return (await send(`/v1/operations/approvals/${name}`, manager, { command: asked.command!.id })).command!;
  };
  const follow = async (runId: string) => {
    let run: { state: string; proof?: { secondApprover?: string }; error?: string };
    do {
      await new Promise((r) => setTimeout(r, 100));
      run = (await (await s.call(`/v1/operations/runs/${runId}`)).json()) as typeof run;
    } while (run.state === 'running');
    return run;
  };
  const record = async () => {
    // Recording a notice only reads: the one who asks runs it at once.
    const drop = await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: NOTICE });
    assert.equal(drop.command?.state, 'done', JSON.stringify(drop));
    return drop.command!.result as {
      matchId: string;
      match: { groups: { id: string; critical?: string }[] };
    };
  };

  assert.equal(
    (await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: { name: 'x.csv' } })).status,
    400,
  );
  // A decline runs nothing. Lab-only records say so in their words.
  const first = await record();
  const plain = first.match.groups.filter((g) => !g.critical).map((g) => g.id);
  assert.deepEqual(plain, ['openssl@3.0.7', 'lodash@4.17.21']);
  const answer = await decide('notice-answer', { matchId: first.matchId, outcome: 'hosted' });
  assert.equal(answer.state, 'failed');
  assert.match(String(answer.result!.error), /lab only/);
  const declined = await decide('fix-decline', {
    matchId: first.matchId,
    groupIds: plain,
    reason: 'Not now',
  });
  assert.deepEqual(declined.result, { ok: true });

  const second = await record();
  assert.equal(
    (
      await send('/v1/operations/commands/fix-run', 'Ben Tan', {
        input: { matchId: second.matchId, groupIds: [] },
      })
    ).status,
    400,
  );
  // A group id may hold a slash: a scoped package (Codex P2 on #270).
  const scoped = await send('/v1/operations/commands/fix-run', 'Ben Tan', {
    input: { matchId: second.matchId, groupIds: ['@scope/name@1.2.3'] },
  });
  assert.equal(scoped.command?.state, 'asked', JSON.stringify(scoped));
  const ran = await decide('fix-run', { matchId: second.matchId, groupIds: plain });
  assert.equal(ran.state, 'done', JSON.stringify(ran));
  const run = await follow(String(ran.result!.runId));
  assert.ok(run.proof && !run.error, JSON.stringify(run));
  // A list is decided once.
  const again = await decide('fix-run', { matchId: second.matchId, groupIds: plain });
  assert.equal(again.state, 'failed');
  assert.match(String(again.result!.error), /no longer known/);

  // The critical fix: the manager's approval is the first one; nothing runs until the second.
  const third = await record();
  const waits = await decide('fix-run', { matchId: third.matchId, groupIds: ['curl@8.4.0'] });
  assert.equal(waits.state, 'done', JSON.stringify(waits));
  const pendingId = String(waits.result!.pendingId);
  assert.ok(pendingId && !waits.result!.runId);
  // The bridge's rule, kept in MOCK too: the manager who gave the first approval cannot give the second one.
  // It is refused before any change: the request stays asked, and the other manager can still decide it.
  const askedSecond = await send('/v1/operations/commands/fix-second', 'Ben Tan', { input: { pendingId } });
  assert.equal(askedSecond.command?.state, 'asked', JSON.stringify(askedSecond));
  const refused = await send('/v1/operations/approvals/fix-second', 'Mei Lin', {
    command: askedSecond.command!.id,
  });
  assert.equal(refused.status, 403);
  const stillAsked = await send('/v1/operations/approvals/fix-second', 'Ben Tan', {
    command: askedSecond.command!.id,
  });
  assert.equal(stillAsked.status, 403, 'the asker is still refused, and the request was not decided');
  const done = (
    await send('/v1/operations/approvals/fix-second', 'Dev Kumar', { command: askedSecond.command!.id })
  ).command!;
  assert.equal(done.state, 'done', JSON.stringify(done));
  const critical = await follow(String(done.result!.runId));
  assert.equal(critical.proof?.secondApprover, 'Dev Kumar', 'the manager who decided');
});

test('LIVE: each step posts its one bridge route with the session of the person who decided', async () => {
  const PEOPLE: Record<string, () => Response> = {
    'ben-token': person('Ben Tan', 'ops'),
    'mei-token': person('Mei Lin', 'manager'),
  };
  const RUN = '0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40';
  const fb = fakeBridge(() => {
    const call = fb.calls.at(-1)!;
    if (call.url.endsWith('/api/signin/me')) return PEOPLE[call.headers['x-df-session']]();
    if (call.url.endsWith('/api/match')) return Response.json({ matchId: 'm-1', match: { groups: [] } });
    // A run and a job that ended with an error naming a file on the bridge's Mac.
    if (call.url.endsWith(`/api/runs/${RUN}`) || call.url.endsWith(`/api/functions/jobs/${RUN}`))
      return Response.json({ state: 'done', results: [], error: 'Failed: /Users/someone/.lab/run.json' });
    return Response.json({ runId: RUN });
  });
  const s = server('LIVE', fb.ask, undefined, [operationsModule()]);
  const send = sender(s, (name) => ({ 'x-df-session': name === 'Ben Tan' ? 'ben-token' : 'mei-token' }));
  const posts = () =>
    fb.calls
      .filter((c) => c.method === 'POST' && !c.url.endsWith('/api/signin/me'))
      .map((c) => [c.url.replace(/^http:\/\/[^/]+/, ''), c.headers['x-df-session'], c.body]);

  await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: NOTICE });
  assert.deepEqual(posts().at(-1), [
    '/api/match',
    'ben-token',
    // recordOnly: the bridge never starts a fix by itself for a notice recorded here, also of an earned type.
    JSON.stringify({ files: [NOTICE], names: [NOTICE.name], recordOnly: true }),
  ]);
  for (const [name, path, input] of [
    ['fix-run', '/api/runs', { matchId: 'm-1', groupIds: ['@scope/name@1.2.3'] }],
    ['fix-second', '/api/runs/second', { pendingId: 'p-1' }],
    ['fix-decline-second', '/api/runs/second/decline', { pendingId: 'p-1', reason: 'Not now' }],
    ['fix-decline', '/api/decline', { matchId: 'm-1', groupIds: ['curl@8.4.0'], reason: 'Not now' }],
    ['notice-answer', '/api/answers', { matchId: 'm-1', outcome: 'not-ours' }],
    ['fix-rollback', '/api/rollbacks', { entryId: '2026-11-15T01:47:28.123Z-abc123' }],
    ['notice-replied', '/api/replied', { dropId: '2026-11-15T01:45:25.001Z-xyz789', file: 'notice.csv' }],
    ['memory-import', '/api/memory/import', { file: makeExport([], new Date('2026-11-14T00:00:00Z')) }],
  ] as const) {
    const before = posts().length;
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(posts().length, before, `asking ${name} posts nothing`);
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', { command: asked.command!.id });
    assert.equal(done.command?.state, 'done', name);
    assert.deepEqual(posts().at(-1), [path, 'mei-token', JSON.stringify(input)]);
  }
  // The reason to restart outside the window is the approving manager's own, at the approval (#264). An asker's
  // reason is not kept; a command that takes nothing more refuses one.
  for (const name of ['fix-run', 'fix-second'] as const) {
    const input = name === 'fix-run' ? { matchId: 'm-1', groupIds: ['curl@8.4.0'] } : { pendingId: 'p-1' };
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', {
      input: { ...input, windowReason: 'The asker wrote this' },
    });
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', {
      command: asked.command!.id,
      decision: { windowReason: 'Mei: the patch cannot wait' },
    });
    assert.equal(done.command?.state, 'done', name);
    assert.deepEqual(JSON.parse(String(posts().at(-1)![2])), {
      ...input,
      windowReason: 'Mei: the patch cannot wait',
    });
    assert.doesNotMatch(String(asked.command!.target), /asker/, 'no free text in the request');
  }
  const decline = await send('/v1/operations/commands/fix-decline', 'Ben Tan', {
    input: { matchId: 'm-1', groupIds: ['curl@8.4.0'], reason: 'Not now' },
  });
  // A decline's reason is free text: it never goes into the public target.
  assert.equal(decline.command!.target, 'notice:decline');
  const extra = await send('/v1/operations/approvals/fix-decline', 'Mei Lin', {
    command: decline.command!.id,
    decision: { windowReason: 'x' },
  });
  assert.equal(extra.status, 400);

  const run = await s.call(`/v1/operations/runs/${RUN}`, { 'x-df-session': 'ben-token' });
  assert.equal(run.status, 200);
  assert.equal(fb.calls.at(-1)!.url.replace(/^http:\/\/[^/]+/, ''), `/api/runs/${RUN}`);
  // A signed-out reader sees that the work ended with an error, never its words; a signed-in person sees them.
  assert.match(((await run.json()) as { error: string }).error, /run\.json/);
  for (const path of [`/v1/operations/runs/${RUN}`, `/v1/operations/functions/jobs/${RUN}`]) {
    const unsigned = (await (await s.call(path, PAGE)).json()) as { error: string };
    assert.equal(unsigned.error, HIDDEN_ERROR, path);
  }
  assert.equal((await s.call('/v1/operations/runs/x', { 'x-df-session': 'ben-token' })).status, 400);
});

test('MOCK: two files under one name are kept as two, the second with a number in its name', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name) => ({ 'x-df-person': encodeURIComponent(name) }));
  // The same basename twice (picked in two goes, or a mail's attachments): the drop's answers name their file,
  // so the second one gets a number, as a saved copy does (Codex P2 on #365).
  const files = [
    {
      name: 'notice.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n',
    },
    {
      name: 'notice.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n',
    },
  ];
  const drop = await send('/v1/operations/commands/notice-drop', 'Ben Tan', { input: { files } });
  assert.equal(drop.command?.state, 'done', JSON.stringify(drop));
  assert.deepEqual((drop.command!.result as { files: string[] }).files, ['notice.csv', 'notice (2).csv']);
});

test('MOCK: a drop whose request is over 1 MB is refused with the same words as the read', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  // Four files of just under 256 KB: the text alone is within 1 MB, but the request around it (the JSON, the
  // file names) is over this route's 1 MB body limit. The answer names the files, not the request (Codex P2).
  const files = [1, 2, 3, 4].map((i) => ({
    name: `${i}.csv`,
    text: `cve,package\n${'x'.repeat(256 * 1024 - 64)}`,
  }));
  const over = await s.call(
    '/v1/operations/commands/notice-drop',
    { ...PAGE, 'x-df-person': encodeURIComponent('Ben Tan'), 'idempotency-key': key() },
    post(JSON.stringify({ input: { files } })),
  );
  assert.equal(over.status, 400);
  const body = await over.text();
  assert.deepEqual(JSON.parse(body), { error: FILES_TOO_LARGE });
  assert.equal(body.includes('cve,package'), false);
});
