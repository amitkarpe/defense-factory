// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: a change applies once, also after kill -9; an unknown state is never repeated.
// Durable state with real processes that are killed (docs/foundation/M1.md, section 4.4): D3, D4, D8, D9.
// The server is the real start (main.ts) with the test module and the mock provider. `kill -9` is SIGKILL.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { openReadOnly, storeFile } from './kernel/db.ts';
import { exitWithin, freePort, pagePortFor, printed, start, type Program } from './test/process.ts';
import { tempFolder } from './test/store.ts';

const SERVER = 'console/server/test/server.ts';
const running: Program[] = [];
after(async () => {
  await Promise.all(running.map((p) => p.stop()));
});

/** One data folder, and servers that are started on it. */
function lab() {
  const dir = join(tempFolder(), 'data');
  const calls = join(dir, '..', 'provider-calls.txt');
  const boot = async (wait = true) => {
    const port = await freePort();
    const program = start(SERVER, {
      DF_CONSOLE_SERVER_PORT: String(port),
      DF_CONSOLE_PORT: String(pagePortFor(port)),
      DF_CONSOLE_DIR: dir,
      DF_DEMO_CALLS: calls,
      DF_APPROVER: 'test-agent',
    });
    running.push(program);
    if (wait) await printed(program, /Console server ready/);
    let made = 0;
    const send = (path: string, person: string, body: unknown) =>
      fetch(`http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-df-console': 'page',
          'x-df-person': person,
          'idempotency-key': `durable-key-${port}-${(made += 1)}`.padEnd(20, '0'),
        },
        body: JSON.stringify(body),
        // A request that waits without end is a failure, not a test that hangs.
        signal: AbortSignal.timeout(8000),
      });
    return { program, port, send };
  };
  const applied = (): string[] =>
    existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean) : [];
  /** Reads the database as a tool does: read-only, with no lock. */
  const read = <T>(sql: string, ...values: string[]): T[] => {
    const db = openReadOnly(storeFile(dir, 'MOCK'));
    try {
      return db.all<T>(sql, ...values).map((row) => ({ ...row }));
    } finally {
      db.close();
    }
  };
  const states = (id: string): string[] =>
    read<{ detail: string }>('SELECT detail FROM events WHERE command = ? ORDER BY seq', id).map(
      (e) => (JSON.parse(e.detail) as { state: string }).state,
    );
  return { dir, boot, applied, read, states };
}
const waitFor = async (what: () => boolean, ms = 10_000): Promise<void> => {
  const until = Date.now() + ms;
  while (!what()) {
    if (Date.now() > until) throw new Error('It did not happen in time.');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const commandOf = async (r: Response): Promise<{ id: string; state: string; seen: unknown }> =>
  ((await r.json()) as { command: { id: string; state: string; seen: unknown } }).command;

test('D1 and D3: a second server on the same database stops; the first keeps working; a restart applies nothing', async () => {
  const l = lab();
  const first = await l.boot();
  assert.match(first.program.output(), /Database: 10 new steps applied/);

  const second = await l.boot(false);
  assert.equal(await exitWithin(second.program), 1);
  assert.match(
    second.program.output(),
    /^STOP: Another console server is the writer of .*console-mock\.sqlite\. Only one may run\./m,
  );
  assert.doesNotMatch(second.program.output(), /ready/);

  const things = await fetch(`http://127.0.0.1:${first.port}/v1/demo/things`);
  assert.equal(things.status, 200);
  const done = await commandOf(
    await first.send('/v1/demo/commands/note', 'Ben Tan', { input: { id: 'a', value: 'kept' }, rev: 1 }),
  );
  assert.equal(done.state, 'done');
  const view = {
    list: '/v1/audit/entries',
    name: 'Kept after restart',
    state: {
      q: 'openssl',
      filters: { kind: ['patched'] },
      sort: 'at',
      order: 'asc',
      columns: ['at', 'what'],
    },
  };
  assert.equal(
    (await commandOf(await first.send('/v1/views/commands/save', 'Ben Tan', { input: view }))).state,
    'done',
  );
  assert.equal(await first.program.stop(), 0);

  // The next start finds its steps recorded, and the data as it was left.
  const again = await l.boot();
  assert.doesNotMatch(again.program.output(), /new step|Recovery/);
  const now = (await (await fetch(`http://127.0.0.1:${again.port}/v1/demo/things`)).json()) as {
    things: unknown[];
  };
  assert.deepEqual(now.things[0], { id: 'a', value: 'kept', rev: 2 });
  const kept = await fetch(`http://127.0.0.1:${again.port}/v1/views/items?list=%2Fv1%2Faudit%2Fentries`, {
    headers: { 'x-df-person': 'Ben Tan' },
  });
  const answer = (await kept.json()) as { data: { name: string; state: unknown }[]; total: number };
  assert.equal(answer.total, 1);
  assert.deepEqual([answer.data[0].name, answer.data[0].state], [view.name, view.state]);
  assert.equal(l.read('SELECT * FROM migrations').length, 10);
});

test('D4 and D8: kill -9 while the provider runs. The restart needs no manual step; of five starts one runs; the result is unknown', async () => {
  const l = lab();
  const first = await l.boot();
  const asked = await commandOf(
    await first.send('/v1/demo/commands/ask', 'Ben Tan', { input: { id: 'a', value: 'slow' }, rev: 1 }),
  );
  // The approval starts the slow provider call. It never answers: the server is killed while it runs.
  const hanging = first
    .send('/v1/demo/approvals/ask', 'Mei Lin', { command: asked.id })
    .catch(() => 'the connection ended');
  await waitFor(() => l.applied().length === 1);
  assert.deepEqual(
    l.states(asked.id),
    ['asked', 'approved', 'started'],
    'started was on disk before the call',
  );
  first.program.child.kill('SIGKILL');
  await first.program.done;
  assert.equal(await hanging, 'the connection ended');

  // Five starts at the same time, with no clean-up by hand: the lock of the dead process is gone with it.
  const five = await Promise.all([1, 2, 3, 4, 5].map(() => l.boot(false)));
  const ends = await Promise.all(five.map((s) => exitWithin(s.program, 4000)));
  const winners = five.filter((_, i) => ends[i] === 'still running');
  assert.equal(winners.length, 1, `one of five runs: ${ends.join(', ')}`);
  assert.equal(ends.filter((code) => code === 1).length, 4);
  for (const [i, s] of five.entries()) {
    if (ends[i] === 1) assert.match(s.program.output(), /^STOP: Another console server is the writer/m);
  }
  const winner = winners[0];
  await printed(winner.program, /Console server ready/);
  assert.match(winner.program.output(), /Recovery: 1 request has an unknown result now\./);

  // Recovery ran once: one line, from the server itself. The provider was not called again.
  assert.deepEqual(l.states(asked.id), ['asked', 'approved', 'started', 'unknown']);
  const lines = l.read<{ actor: string; detail: string }>(
    'SELECT actor, detail FROM events WHERE command = ? ORDER BY seq',
    asked.id,
  );
  assert.equal(lines.at(-1)!.actor, 'Console server');
  assert.equal(
    l.read<{ state: string }>('SELECT state FROM commands WHERE id = ?', asked.id)[0].state,
    'unknown',
  );
  assert.deepEqual(l.applied(), ['a=slow'], '0 more apply calls');

  // The same approval again does not run it. Another manager cannot either.
  const same = await commandOf(await winner.send('/v1/demo/approvals/ask', 'Mei Lin', { command: asked.id }));
  assert.equal(same.state, 'unknown');
  assert.equal((await winner.send('/v1/demo/approvals/ask', 'Dev Kumar', { command: asked.id })).status, 409);
  assert.deepEqual(l.applied(), ['a=slow']);
  // The audit lines have no gap after all of this.
  const { lines: total, last } = l.read<{ lines: number; last: number }>(
    'SELECT COUNT(*) AS lines, MAX(seq) AS last FROM events',
  )[0];
  assert.equal(total, last);
  // A clean stop and one more start: nothing is left to recover.
  assert.equal(await winner.program.stop(), 0);
  const later = await l.boot();
  assert.doesNotMatch(later.program.output(), /Recovery/);
});

test('D9: the process dies after apply returned and before the end state is stored. Unknown, one apply, a read-back, no second apply', async () => {
  const l = lab();
  const first = await l.boot();
  const asked = await commandOf(
    await first.send('/v1/demo/commands/ask', 'Ben Tan', { input: { id: 'b', value: 'die-after' }, rev: 1 }),
  );
  await first.send('/v1/demo/approvals/ask', 'Mei Lin', { command: asked.id }).catch(() => undefined);
  assert.notEqual(await exitWithin(first.program), 'still running');
  assert.equal(first.program.child.signalCode, 'SIGKILL');
  // The provider did the change (one call, and it returned). The database still says "started".
  assert.deepEqual(l.applied(), ['b=die-after']);
  assert.deepEqual(l.states(asked.id), ['asked', 'approved', 'started']);

  const next = await l.boot();
  assert.match(next.program.output(), /Recovery: 1 request has an unknown result now\./);
  assert.deepEqual(l.states(asked.id), ['asked', 'approved', 'started', 'unknown']);
  // The thing in this database was not changed: the server does not know the result.
  const things = (await (await fetch(`http://127.0.0.1:${next.port}/v1/demo/things`)).json()) as {
    things: unknown[];
  };
  assert.deepEqual(things.things[1], { id: 'b', value: 'first', rev: 1 });

  // A read-back records what the provider sees: it was applied once.
  const seen = await commandOf(await next.send('/v1/demo/readbacks/ask', 'Ben Tan', { command: asked.id }));
  assert.deepEqual([seen.state, seen.seen], ['unknown', { applied: 1, last: 'die-after' }]);
  const same = await commandOf(await next.send('/v1/demo/approvals/ask', 'Mei Lin', { command: asked.id }));
  assert.equal(same.state, 'unknown');
  assert.deepEqual(l.applied(), ['b=die-after'], 'apply was called once in total');
  assert.equal(
    l.read<{ label: string }>('SELECT label FROM commands WHERE id = ?', asked.id)[0].label,
    'TEST',
  );
});
