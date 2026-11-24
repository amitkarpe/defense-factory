// Safety rule (docs/TESTING.md): The asker never approves. Here: the asker never decides; a refused request stays final; the log line is written before the work.
// Commands and the journal (docs/foundation/M1.md, sections 3.4, 4.3 and 4.4), inside one process.
// D7, A1, A9, A12, and the order of writes. The tests that kill a server are in ../durable.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { error, fakeBridge, HOST, ORIGIN, PAGE, post, server } from '../test/app.ts';
import { demoModule, mockProvider } from '../test/demo.ts';
import { tempStore } from '../test/store.ts';
import { authFor } from './auth.ts';
import { createApp } from './http.ts';
import type { CommandView } from './journal.ts';
import type { ChangeCommand, Command, OperationCommand } from './module.ts';

type Server = ReturnType<typeof server>;
const BEN = { ...PAGE, 'x-df-person': 'Ben Tan' }; // ops
const MEI = { ...PAGE, 'x-df-person': 'Mei Lin' }; // manager
const DEV = { ...PAGE, 'x-df-person': 'Dev Kumar' }; // manager
let made = 0;
const newKey = (): string => `test-key-${String((made += 1)).padStart(12, '0')}`;
/** A request must get its answer soon. One that waits without end is a failure, not a test that hangs. */
const soon = async <T>(answer: Promise<T>, ms = 5000): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer in ${ms} ms.`)), ms);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
};
const sendNoLimit = (
  s: Server,
  path: string,
  headers: Record<string, string>,
  body: unknown,
  key = newKey(),
) => s.call(path, { ...headers, 'idempotency-key': key }, post(JSON.stringify(body)));
const send = (s: Server, path: string, headers: Record<string, string>, body: unknown, key = newKey()) =>
  soon(sendNoLimit(s, path, headers, body, key));
const command = async (r: Response): Promise<CommandView> =>
  ((await r.json()) as { command: CommandView }).command;
const count = (s: Server, table: string): number =>
  s.store.read.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)!.n;
const thing = (s: Server, id: string) =>
  ({ ...s.store.read.get('SELECT value, rev FROM demo_things WHERE id = ?', id) }) as {
    value: string;
    rev: number;
  };
interface EventRow {
  seq: number;
  actor: string;
  role: string;
  action: string;
  target: string;
  detail: string;
}
const events = (s: Server, id: string): EventRow[] =>
  s.store.read.all<EventRow>(
    'SELECT seq, actor, role, action, target, detail FROM events WHERE command = ? ORDER BY seq',
    id,
  );
const states = (s: Server, id: string): string[] =>
  events(s, id).map((e) => (JSON.parse(e.detail) as { state: string }).state);

test('a change command is one transaction: the change, the journal line and the audit line', async () => {
  const s = server('MOCK');
  const r = await send(s, '/v1/demo/commands/note', BEN, { input: { id: 'a', value: 'second' }, rev: 1 });
  assert.equal(r.status, 200);
  const done = await command(r);
  assert.deepEqual(
    [done.state, done.result, done.askedBy, done.approvedBy, done.label, done.target],
    ['done', { rev: 2 }, 'Ben Tan', null, null, 'thing:a'],
  );
  assert.deepEqual(thing(s, 'a'), { value: 'second', rev: 2 });
  assert.deepEqual([count(s, 'commands'), count(s, 'events')], [1, 1]);
  const [line] = events(s, done.id);
  assert.deepEqual(
    [line.seq, line.actor, line.role, line.action, line.target],
    [1, 'Ben Tan', 'ops', 'demo.note', 'thing:a'],
  );

  // D5 through the command: the change breaks after its write. Nothing of it is stored.
  const broken = await send(s, '/v1/demo/commands/note', BEN, { input: { id: 'b', value: 'throw' }, rev: 1 });
  assert.equal(broken.status, 500);
  assert.deepEqual(thing(s, 'b'), { value: 'first', rev: 1 });
  assert.deepEqual([count(s, 'commands'), count(s, 'events')], [1, 1]);
});

test('D7: the same request twice is one line and one answer; another body, and a stale revision, are 409', async () => {
  const s = server('MOCK');
  const key = newKey();
  const body = { input: { id: 'a', value: 'second' }, rev: 1 };
  const first = await (await send(s, '/v1/demo/commands/note', BEN, body, key)).json();
  const changes = s.store.changes();
  // The same body with its keys in another order is the same request.
  const again = await send(
    s,
    '/v1/demo/commands/note',
    BEN,
    { rev: 1, input: { value: 'second', id: 'a' } },
    key,
  );
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), first);
  assert.equal(s.store.changes(), changes, 'the repeat wrote nothing');
  assert.deepEqual(thing(s, 'a'), { value: 'second', rev: 2 });

  const other = await send(
    s,
    '/v1/demo/commands/note',
    BEN,
    { input: { id: 'a', value: 'third' }, rev: 2 },
    key,
  );
  assert.equal(other.status, 409);
  assert.match(await error(other), /key was used for another request/);
  // The same key and body from another person is not that person's request.
  assert.equal((await send(s, '/v1/demo/commands/note', MEI, body, key)).status, 409);
  // The same key for another command.
  assert.equal((await send(s, '/v1/demo/commands/ask', BEN, body, key)).status, 409);

  // The person looked at revision 1, and it is 2 now.
  const stale = await send(s, '/v1/demo/commands/note', BEN, { input: { id: 'a', value: 'late' }, rev: 1 });
  assert.equal(stale.status, 409);
  assert.match(await error(stale), /changed after you looked/);

  // The input check (400) comes before the repeat and the revision.
  const bad: [unknown, string?][] = [
    [{ input: { id: 'a', value: 'x' } }], // no revision
    [{ input: { id: 'a', value: 'x' }, rev: '1' }],
    [{ input: { id: 'A!', value: 'x' }, rev: 2 }],
    [{ input: { id: 'a' }, rev: 2 }],
    [{ rev: 2 }],
    [[1, 2]],
    [{ input: { id: 'a', value: 'x' }, rev: 2 }, 'short'],
    [{ input: { id: 'a', value: 'x' }, rev: 2 }, ''],
    [{ input: { id: 'a', value: 'x' }, rev: 2 }, 'a key with spaces in it'],
  ];
  for (const [data, badKey] of bad) {
    const r = await send(s, '/v1/demo/commands/note', BEN, data, badKey ?? newKey());
    assert.equal(r.status, 400, JSON.stringify([data, badKey]));
  }
  const notJson = await s.call(
    '/v1/demo/commands/note',
    { ...BEN, 'idempotency-key': newKey() },
    post('{"input":'),
  );
  assert.equal(notJson.status, 400);
  assert.deepEqual([count(s, 'commands'), count(s, 'events')], [1, 1]);
  assert.deepEqual(thing(s, 'a'), { value: 'second', rev: 2 });
});

test('an operation: asked, approved, started, done. Each state has its audit line, and the provider runs once', async () => {
  const s = server('MOCK');
  const asked = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'a', value: 'x' }, rev: 1 }),
  );
  assert.deepEqual([asked.state, asked.askedBy, asked.label], ['asked', 'Ben Tan', null]);
  assert.deepEqual(s.applied(), [], 'nothing runs before the approval');
  assert.deepEqual(thing(s, 'a'), { value: 'first', rev: 1 });

  // The person who asked may not approve: the role decides (ops asks, a manager decides).
  assert.equal((await send(s, '/v1/demo/approvals/ask', BEN, { command: asked.id })).status, 403);
  assert.equal((await send(s, '/v1/demo/approvals/ask', MEI, { command: 'no-such-request' })).status, 404);
  assert.equal((await send(s, '/v1/demo/approvals/ask', MEI, {})).status, 400);

  const done = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
  assert.deepEqual(
    [done.state, done.result, done.approvedBy, done.label],
    ['done', { set: 'x' }, 'Mei Lin', 'TEST'],
  );
  assert.deepEqual(s.applied(), ['a=x']);
  assert.deepEqual(thing(s, 'a'), { value: 'x', rev: 2 });
  assert.deepEqual(states(s, asked.id), ['asked', 'approved', 'started', 'done']);
  assert.deepEqual(
    events(s, asked.id).map((e) => e.actor),
    ['Ben Tan', 'Mei Lin', 'Mei Lin', 'Mei Lin'],
  );

  // The same approval again: the same answer, no second run, no new line. Another manager: already decided.
  const again = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
  assert.deepEqual(again, done);
  assert.equal((await send(s, '/v1/demo/approvals/ask', DEV, { command: asked.id })).status, 409);
  assert.deepEqual(s.applied(), ['a=x']);
  assert.equal(events(s, asked.id).length, 4);
  // A read-back is for an unknown result only.
  assert.equal((await send(s, '/v1/demo/readbacks/ask', BEN, { command: asked.id })).status, 409);

  // The provider refuses: failed, with its words. The thing is as it was.
  const failing = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'b', value: 'fail' }, rev: 1 }),
  );
  const failed = await command(await send(s, '/v1/demo/approvals/ask', DEV, { command: failing.id }));
  assert.deepEqual([failed.state, failed.result], ['failed', { error: 'The provider refused it.' }]);
  assert.deepEqual(thing(s, 'b'), { value: 'first', rev: 1 });
  assert.deepEqual(states(s, failing.id), ['asked', 'approved', 'started', 'failed']);
  assert.deepEqual(
    s.store.read.get<{ lines: number; last: number }>(
      'SELECT COUNT(*) AS lines, MAX(seq) AS last FROM events',
    )!.lines,
    8,
  );
});

// Goal N (#577): one ask makes one request, and the same click again stays repeat-safe after the request is decided.
test('the same ask with a new key gets the open request; its key still answers after the decision', async () => {
  const s = server('MOCK');
  const body = { input: { id: 'a', value: 'x' }, rev: 1 };
  const k1 = newKey();
  const k2 = newKey();
  const first = await command(await send(s, '/v1/demo/commands/ask', BEN, body, k1));
  const second = await command(await send(s, '/v1/demo/commands/ask', BEN, body, k2));
  assert.equal(second.id, first.id, 'no second request for the same ask');
  await send(s, '/v1/demo/approvals/ask', MEI, { command: first.id });
  const retry = await command(await send(s, '/v1/demo/commands/ask', BEN, body, k2));
  assert.equal(retry.id, first.id, 'the second key still gets the first request, now decided');
  assert.equal(count(s, 'commands'), 1);
});

test('a request that did not start is refused again, by the same manager or another (ADR 0010)', async () => {
  const s = server('MOCK');
  // Ben asks, Mei approves, and the provider refuses it: the request ends as "Did not start".
  const asked = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'b', value: 'fail' }, rev: 1 }),
  );
  const failed = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
  assert.deepEqual([failed.state, failed.result], ['failed', { error: 'The provider refused it.' }]);
  const lines = events(s, asked.id).length;

  // The same manager's approval again is not "the same approval": a request that did not start is final.
  const same = await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id });
  assert.equal(same.status, 409);
  assert.match(await error(same), /^This request did not start\. Ask again\.$/);
  // A second manager is refused as before.
  const other = await send(s, '/v1/demo/approvals/ask', DEV, { command: asked.id });
  assert.equal(other.status, 409);
  assert.match(await error(other), /already decided/);

  // Nothing ran again, and no line was written.
  assert.deepEqual(s.applied(), ['b=fail']);
  assert.equal(events(s, asked.id).length, lines);
  assert.deepEqual(states(s, asked.id), ['asked', 'approved', 'started', 'failed']);

  // A request that is done still answers the same approval again with its view.
  const good = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'a', value: 'x' }, rev: 1 }),
  );
  const done = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: good.id }));
  assert.deepEqual(await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: good.id })), done);
});

test('the second look: the person who asked never decides, also when the roles allow it', async () => {
  // A module whose managers may ask and decide. The kernel still wants a second person.
  const both: OperationCommand<{ id: string; value: string }> = {
    kind: 'operation',
    action: 'twohats.ask',
    approve: 'twohats.decide',
    modes: ['MOCK'],
    input: (raw) => raw as { id: string; value: string },
    target: (input) => `thing:${input.id}`,
    operation: 'demo-set',
  };
  const s = server('MOCK', undefined, undefined, [
    {
      id: 'twohats',
      actions: { 'twohats.ask': ['manager'], 'twohats.decide': ['manager'] },
      commands: [both],
    },
  ]);
  const asked = await command(
    await send(s, '/v1/twohats/commands/ask', DEV, { input: { id: 'a', value: 'x' } }),
  );
  const own = await send(s, '/v1/twohats/approvals/ask', DEV, { command: asked.id });
  assert.equal(own.status, 403);
  assert.match(await own.text(), /Another person must decide/);
  assert.deepEqual(s.applied(), [], 'nothing ran');
  const done = await command(await send(s, '/v1/twohats/approvals/ask', MEI, { command: asked.id }));
  assert.deepEqual([done.state, done.askedBy, done.approvedBy], ['done', 'Dev Kumar', 'Mei Lin']);
});

test('an approval is refused when the thing changed after the request was made', async () => {
  const s = server('MOCK');
  const asked = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'b', value: 'x' }, rev: 1 }),
  );
  await send(s, '/v1/demo/commands/note', MEI, { input: { id: 'b', value: 'other' }, rev: 1 });
  const late = await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id });
  assert.equal(late.status, 409);
  assert.match(await error(late), /changed after you looked/);
  assert.deepEqual(s.applied(), []);
  assert.deepEqual(states(s, asked.id), ['asked']);
});

test('started is on disk before the provider is called; after a stop the result is unknown and is never applied again', async () => {
  const s = server('MOCK');
  const asked = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'a', value: 'slow' }, rev: 1 }),
  );
  void sendNoLimit(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }); // the provider never answers
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(s.applied(), ['a=slow']);
  assert.deepEqual(states(s, asked.id), ['asked', 'approved', 'started'], 'committed before the call');

  // What the next start does, after it holds the lock.
  assert.equal(s.journal.recover(), 1);
  assert.equal(s.journal.recover(), 0, 'recovery finds nothing the second time');
  assert.deepEqual(states(s, asked.id), ['asked', 'approved', 'started', 'unknown']);
  const line = events(s, asked.id).at(-1)!;
  assert.deepEqual([line.actor, line.role], ['Console server', 'system']);

  // No second try: not by the same manager, not by another one.
  const same = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
  assert.equal(same.state, 'unknown');
  assert.equal((await send(s, '/v1/demo/approvals/ask', DEV, { command: asked.id })).status, 409);
  assert.deepEqual(s.applied(), ['a=slow']);

  // A read-back records what the provider sees. The state stays unknown, and nothing is applied.
  const seen = await command(await send(s, '/v1/demo/readbacks/ask', BEN, { command: asked.id }));
  assert.deepEqual([seen.state, seen.seen], ['unknown', { applied: 1, last: 'slow' }]);
  assert.equal((await send(s, '/v1/demo/readbacks/ask', MEI, { command: asked.id })).status, 403);
  assert.deepEqual(s.applied(), ['a=slow']);
  assert.deepEqual(thing(s, 'a'), { value: 'first', rev: 1 });
  assert.equal(events(s, asked.id).length, 5);
});

test('the provider answered and the end state cannot be stored: the request is unknown, not stuck at started', async () => {
  // "unstorable": the module's own write breaks after the provider answered. "odd": the result is not JSON.
  for (const value of ['unstorable', 'odd']) {
    const s = server('MOCK');
    const asked = await command(
      await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'a', value }, rev: 1 }),
    );
    const answer = await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id });
    assert.equal(answer.status, 200, value);
    assert.equal((await command(answer)).state, 'unknown', value);
    assert.deepEqual(states(s, asked.id), ['asked', 'approved', 'started', 'unknown'], value);
    const last = events(s, asked.id).at(-1)!;
    assert.deepEqual([last.actor, last.role], ['Console server', 'system']);
    assert.match((JSON.parse(last.detail) as { why: string }).why, /could not be stored/);
    // Nothing of the broken step is stored, and the provider ran once.
    assert.deepEqual(thing(s, 'a'), { value: 'first', rev: 1 }, value);
    assert.deepEqual(s.applied(), [`a=${value}`]);

    // Without a restart: the approval again only reads, and a read-back works.
    const again = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
    assert.equal(again.state, 'unknown');
    const seen = await command(await send(s, '/v1/demo/readbacks/ask', BEN, { command: asked.id }));
    assert.deepEqual([seen.state, seen.seen], ['unknown', { applied: 1, last: value }]);
    assert.deepEqual(s.applied(), [`a=${value}`], 'never applied again');
    assert.equal(s.journal.recover(), 0, 'nothing is left for the next start');
  }
});

test('a request that stopped at approved never reached the provider: its approver can let it go on, once', async () => {
  const s = server('MOCK');
  const asked = await command(
    await send(s, '/v1/demo/commands/ask', BEN, { input: { id: 'a', value: 'x' }, rev: 1 }),
  );
  // The state that a server leaves when it ends between step 1 and step 2.
  s.store.tx((tx) =>
    tx.run(
      `UPDATE commands SET state = 'approved', approved_by = 'Mei Lin', label = 'TEST' WHERE id = ?`,
      asked.id,
    ),
  );
  assert.equal(s.journal.recover(), 0, 'approved is not started: recovery leaves it');
  assert.equal((await send(s, '/v1/demo/approvals/ask', DEV, { command: asked.id })).status, 409);
  assert.deepEqual(s.applied(), []);
  const done = await command(await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id }));
  assert.deepEqual([done.state, done.approvedBy, done.label], ['done', 'Mei Lin', 'TEST']);
  await send(s, '/v1/demo/approvals/ask', MEI, { command: asked.id });
  assert.deepEqual(s.applied(), ['a=x'], 'it ran once');
  assert.deepEqual(states(s, asked.id), ['asked', 'started', 'done']);
});

test('A12: a request cannot name the approval label or another actor', async () => {
  const s = server('MOCK'); // this server's label is TEST
  const forged = {
    label: 'HUMAN',
    actor: 'Dev Kumar',
    askedBy: 'Dev Kumar',
    approvedBy: 'Dev Kumar',
    state: 'done',
  };
  const headers = { 'x-df-label': 'HUMAN', 'x-df-approver': 'Dev Kumar', 'x-df-actor': 'Dev Kumar' };
  const asked = await command(
    await send(
      s,
      '/v1/demo/commands/ask',
      { ...BEN, ...headers },
      { input: { id: 'a', value: 'x', ...forged }, rev: 1, ...forged },
    ),
  );
  assert.deepEqual([asked.state, asked.askedBy, asked.label], ['asked', 'Ben Tan', null]);
  const done = await command(
    await send(s, '/v1/demo/approvals/ask', { ...MEI, ...headers }, { command: asked.id, ...forged }),
  );
  assert.deepEqual(
    [done.state, done.askedBy, done.approvedBy, done.label],
    ['done', 'Ben Tan', 'Mei Lin', 'TEST'],
  );
  const row = s.store.read.get<{ input: string; asked_by: string; approved_by: string; label: string }>(
    'SELECT input, asked_by, approved_by, label FROM commands WHERE id = ?',
    asked.id,
  )!;
  assert.deepEqual(
    { ...row },
    { input: '{"id":"a","value":"x"}', asked_by: 'Ben Tan', approved_by: 'Mei Lin', label: 'TEST' },
  );
  const text = JSON.stringify(s.store.read.all('SELECT * FROM events'));
  assert.equal(/HUMAN|Dev Kumar/.test(text), false, 'the forged words are in no audit line');
});

test('A1: a LIVE server refuses every command, with every mix of headers, and writes nothing', async () => {
  const people: Record<string, object> = {
    'ops-token': { name: 'Asha Rao', role: 'ops' },
    'manager-token': { name: 'Mei Tan', role: 'manager' },
  };
  let token = '';
  const bridge = fakeBridge(() =>
    Response.json(people[token] ?? { error: 'Not signed in.' }, { status: people[token] ? 200 : 401 }),
  );
  const s = server('LIVE', bridge.ask);
  const who: [Record<string, string>, 'reader' | 'ops' | 'manager'][] = [
    [{}, 'reader'],
    [{ 'x-df-person': 'Mei Lin' }, 'reader'],
    [{ 'x-df-session': 'ops-token' }, 'ops'],
    [{ 'x-df-session': 'manager-token' }, 'manager'],
    [{ 'x-df-session': 'manager-token', 'x-df-person': 'Ben Tan' }, 'manager'],
  ];
  // The list is made from the registry: a new command is covered without a change here.
  const routes = s.routes.filter((r) => r.changes);
  assert.equal(s.commands.length, 2);
  assert.equal(routes.length, 4);
  let tried = 0;
  let closed = 0;
  const before = s.store.changes();
  for (const route of routes) {
    const body = route.path.includes('/commands/')
      ? { input: { id: 'a', value: 'x' }, rev: 1 }
      : { command: 'any-request' };
    for (const [headers, role] of who) {
      for (const query of ['', '?mode=LIVE', '?mode=MOCK']) {
        token = headers['x-df-session'] ?? '';
        const r = await send(s, `${route.path}${query}`, { ...PAGE, ...headers }, body);
        const may = (s.policy[route.action!] as readonly string[]).includes(role);
        const want = query === '?mode=MOCK' ? 400 : may ? 409 : 403;
        assert.equal(r.status, want, `${role} ${route.path}${query} ${JSON.stringify(headers)}`);
        if (want === 409) {
          assert.equal(await error(r), 'Live changes still run in the old page.');
          closed += 1;
        }
        tried += 1;
      }
    }
  }
  assert.equal(tried, 4 * 5 * 3);
  assert.ok(closed >= 8, 'some requests were valid in every other way, and got the exact 409');
  assert.deepEqual([count(s, 'commands'), count(s, 'events')], [0, 0], 'zero journal lines');
  assert.equal(s.store.changes(), before, 'no row was changed');
  assert.deepEqual(s.applied(), [], 'zero provider calls');
});

const build = (mode: 'MOCK' | 'LIVE', extra: { provider?: boolean; commands?: Command[] } = {}) => {
  const demo = demoModule();
  const module = extra.commands ? { ...demo.module, commands: extra.commands } : demo.module;
  return createApp({
    mode,
    auth: authFor(mode === 'MOCK' ? { mode } : { mode, bridgeUrl: 'http://127.0.0.1:4401' }),
    modules: [module],
    hosts: [HOST],
    origins: [ORIGIN],
    store: tempStore(mode, [demo.module]),
    label: 'TEST',
    provider: extra.provider ? mockProvider().provider : undefined,
  });
};

test('the LIVE locks (M1, opened only by M5): no provider of its own; LIVE only for the closed bridge list', () => {
  const [note, ask] = demoModule().module.commands as [ChangeCommand, OperationCommand];
  assert.throws(() => build('LIVE', { provider: true }), /A LIVE server gets no provider of its own/);
  const mockOnly = /must be MOCK only, unless it is on the bridge list/;
  assert.throws(() => build('MOCK', { commands: [{ ...note, modes: ['MOCK', 'LIVE'] }] }), mockOnly);
  assert.throws(() => build('MOCK', { commands: [{ ...ask, modes: ['LIVE'] }] }), mockOnly);
  assert.throws(() => build('MOCK', { commands: [{ ...ask, modes: [] }] }), mockOnly);
  // On the bridge list, a command may run in LIVE; only a read-only operation may skip the second look.
  const install = { ...ask, operation: 'patch-install', modes: ['MOCK', 'LIVE'] } as OperationCommand;
  assert.doesNotThrow(() => build('LIVE', { commands: [install] }));
  assert.throws(() => build('LIVE', { commands: [{ ...install, readOnly: true }] }), /not a read-only check/);
  assert.throws(() => build('MOCK', { commands: [{ ...ask, readOnly: true }] }), /not a read-only check/);
  assert.doesNotThrow(() =>
    build('LIVE', { commands: [{ ...install, operation: 'patch-scan', readOnly: true }] }),
  );
  // A command is declared like a route: its action is in the module's table, and the approval is another action.
  assert.throws(() => build('MOCK', { commands: [{ ...note, action: 'demo.other' }] }), /not in its actions/);
  assert.throws(
    () => build('MOCK', { commands: [{ ...note, action: 'audit.note' }] }),
    /cannot be the action of a command/,
  );
  assert.throws(
    () => build('MOCK', { commands: [{ ...ask, approve: 'demo.ask' }] }),
    /needs another action for its approval/,
  );
  assert.throws(
    () => build('MOCK', { commands: [{ ...ask, approve: 'demo.nothing' }] }),
    /not in its actions/,
  );
  assert.throws(() => build('MOCK', { commands: [note, note] }), /declared twice/);
  assert.doesNotThrow(() => build('MOCK', { provider: true }));
});

test('the order of checks for a command: role, then open in this mode, then input, then repeat and revision', async () => {
  // A MOCK server with no provider: the operation is not open here.
  const closed = build('MOCK');
  const call = (app: typeof closed, path: string, headers: Record<string, string>, body: string) =>
    app.app.request(`http://${HOST}${path}`, {
      method: 'POST',
      body,
      headers: { host: HOST, 'idempotency-key': newKey(), ...headers },
    });
  const READER = PAGE;
  // Role before everything of the command: a bad body and a closed command still give 403.
  assert.equal((await call(closed, '/v1/demo/commands/ask', READER, 'not json')).status, 403);
  // Open in this mode before the input: a bad body still gives 409.
  const notOpen = await call(closed, '/v1/demo/commands/ask', BEN, 'not json');
  assert.equal(notOpen.status, 409);
  assert.equal(await error(notOpen), 'This change is not open in this mode.');
  assert.equal((await call(closed, '/v1/demo/approvals/ask', MEI, '{}')).status, 409);
  // A change command needs no provider: it is open, so the input is checked.
  assert.equal((await call(closed, '/v1/demo/commands/note', BEN, 'not json')).status, 400);

  const open = build('MOCK', { provider: true });
  assert.equal((await call(open, '/v1/demo/commands/ask', BEN, 'not json')).status, 400);
  // Input before revision: a bad input with a stale revision is 400, a good input with a stale revision is 409.
  assert.equal((await call(open, '/v1/demo/commands/ask', BEN, '{"input":{"id":"a"},"rev":7}')).status, 400);
  assert.equal(
    (await call(open, '/v1/demo/commands/ask', BEN, '{"input":{"id":"a","value":"x"},"rev":7}')).status,
    409,
  );
});

test('A9: a read never changes the database', async () => {
  const s = server('MOCK');
  await send(s, '/v1/demo/commands/note', BEN, { input: { id: 'a', value: 'second' }, rev: 1 });
  const reads = s.routes.filter((r) => !r.changes);
  assert.ok(
    reads.some((r) => r.method === 'POST'),
    'the export POST is a read',
  );
  const before = s.store.changes();
  let answered = 0;
  for (const route of reads) {
    const people: Record<string, string>[] = [{}, { 'x-df-person': 'Ben Tan' }, { 'x-df-person': 'Mei Lin' }];
    for (const headers of people) {
      const r =
        route.method === 'POST'
          ? await s.call(route.path, { ...PAGE, ...headers }, post('{"ids":[1,2]}'))
          : await s.call(route.path, headers);
      if (r.status === 200) answered += 1;
      assert.equal(s.store.changes(), before, `${route.method} ${route.path}`);
    }
  }
  assert.ok(answered >= reads.length, 'the reads did answer');
  const things = (await (await s.call('/v1/demo/things')).json()) as { things: unknown[] };
  assert.deepEqual(things.things[0], { id: 'a', value: 'second', rev: 2 });
  // A refused command changes nothing either.
  await send(s, '/v1/demo/commands/note', PAGE, { input: { id: 'a', value: 'x' }, rev: 2 });
  await send(s, '/v1/demo/commands/note', BEN, { input: { id: 'a', value: 'x' }, rev: 1 });
  assert.equal(s.store.changes(), before);
});
