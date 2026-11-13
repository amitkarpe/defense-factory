// The fix run of a notice (docs/foundation/M5.md, slice 5). MOCK: the old page's sample backend does the work.
// LIVE: the one bridge route of the closed list, with the session of the person who decided.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from '../../../../app/src/core/samplenotice.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { operationsModule } from './index.ts';

type Command = { id: string; state: string; result: Record<string, unknown> | null };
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
  const same = await decide('fix-second', { pendingId });
  assert.equal(same.state, 'failed');
  assert.match(String(same.result!.error), /cannot give the second one/);
  const done = await decide('fix-second', { pendingId }, 'Dev Kumar');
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
    JSON.stringify({ files: [NOTICE], names: [NOTICE.name] }),
  ]);
  for (const [name, path, input] of [
    // The window reason goes on to the bridge, which asks for it when a fix restarts a server outside the window.
    ['fix-run', '/api/runs', { matchId: 'm-1', groupIds: ['@scope/name@1.2.3'], windowReason: 'Urgent' }],
    ['fix-second', '/api/runs/second', { pendingId: 'p-1', windowReason: 'Urgent' }],
    ['fix-decline-second', '/api/runs/second/decline', { pendingId: 'p-1', reason: 'Not now' }],
    ['fix-decline', '/api/decline', { matchId: 'm-1', groupIds: ['curl@8.4.0'], reason: 'Not now' }],
    ['notice-answer', '/api/answers', { matchId: 'm-1', outcome: 'not-ours' }],
    ['fix-rollback', '/api/rollbacks', { entryId: 'e-1' }],
    ['notice-replied', '/api/replied', { dropId: 'd-1', file: 'notice.csv' }],
  ] as const) {
    const before = posts().length;
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(posts().length, before, `asking ${name} posts nothing`);
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', { command: asked.command!.id });
    assert.equal(done.command?.state, 'done', name);
    assert.deepEqual(posts().at(-1), [path, 'mei-token', JSON.stringify(input)]);
  }
  const run = await s.call(`/v1/operations/runs/${RUN}`, { 'x-df-session': 'ben-token' });
  assert.equal(run.status, 200);
  assert.equal(fb.calls.at(-1)!.url.replace(/^http:\/\/[^/]+/, ''), `/api/runs/${RUN}`);
  assert.equal((await s.call('/v1/operations/runs/x', { 'x-df-session': 'ben-token' })).status, 400);
});
