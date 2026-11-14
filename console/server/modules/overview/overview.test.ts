// The Overview adds up what the other modules give. Its numbers must agree with the log they come from.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LabNow, Overview } from '../../../contract/overview.ts';
import { foldLog, type LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { HIDDEN_ERROR } from '../../kernel/auth.ts';
import { fakeBridge, PAGE, person, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { auditModule } from '../audit/index.ts';
import { mockText } from '../audit/mock.ts';
import { fromLog, overviewModule, overviewOf } from './index.ts';

const DAY = 24 * 3600_000;
const sgDay = (ms: number) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);
const entry = (n: number, at: number, more: Partial<LedgerEntry>): LedgerEntry => ({
  id: `ov-${n}`,
  at: new Date(at).toISOString(),
  kind: 'drop',
  mode: 'LAB',
  who: 'Mei Lin',
  what: 'x',
  outcome: 'Read.',
  ...more,
});

test('the overview on the mock log: the tiles, the trend and the bars agree with the log', () => {
  const entries = foldLog(mockText());
  const o = overviewOf(entries, false, 4);
  assert.equal(o.lines, entries.length);
  assert.equal(o.trend.length, 30);
  assert.equal(o.trend.at(-1)?.day, sgDay(Date.parse(o.asOf)));
  const kind = (k: string) => o.byKind.find((b) => b.kind === k)?.n ?? 0;
  // Each line of the 30 days is counted once, by its kind; the trend counts the same reads and runs.
  assert.equal(
    o.trend.reduce((n, p) => n + p.read, 0),
    kind('drop'),
  );
  assert.equal(
    o.trend.reduce((n, p) => n + p.runs, 0),
    kind('approved') + kind('patched'),
  );
  assert.ok(o.tiles.read.value > 0 && o.tiles.read.value <= kind('drop'));
  assert.equal(o.accounts.length, 5);
  assert.ok(o.accounts.every((a, i) => i === 0 || o.accounts[i - 1].n >= a.n));
  assert.equal(o.tiles.person.value, o.waiting.length);
});

test('a run that only started is a fix run, not a finished fix (#243)', () => {
  const now = Date.UTC(2026, 10, 13, 6);
  const o = fromLog(
    [entry(1, now - 3600_000, { kind: 'approved', outcome: 'Started' })],
    true,
    new Date(now),
  );
  assert.deepEqual(o.runs, { value: 1, before: 0 });
  assert.equal(o.byKind[0].label, 'Fix runs approved');
});

test('LIVE: the 7 and 30 days end now, so an old log shows quiet days (#243)', () => {
  const now = Date.UTC(2026, 10, 13, 6);
  const old = [0, 1, 2].map((n) => entry(n, now - (40 + n) * DAY, { kind: n ? 'approved' : 'drop' }));
  const o = fromLog(old, true, new Date(now));
  assert.equal(o.asOf, new Date(now).toISOString());
  assert.deepEqual(
    [o.read, o.runs],
    [
      { value: 0, before: 0 },
      { value: 0, before: 0 },
    ],
  );
  assert.equal(o.trend.at(-1)?.day, sgDay(now));
  assert.equal(
    o.trend.reduce((n, p) => n + p.read + p.runs, 0),
    0,
  );
  assert.deepEqual(o.byKind, []);
});

test('a big log does not overflow the stack (#243)', () => {
  const start = Date.UTC(2026, 0, 1);
  const many = Array.from({ length: 200_000 }, (_, n) => entry(n, start + n * 1000, {}));
  assert.equal(fromLog(many, false).asOf, new Date(start + 199_999 * 1000).toISOString());
});

test('LIVE: the clean record follows the clock with no new line (#243)', async () => {
  const file = join(tempFolder(), 'ledger.jsonl');
  const started = Date.UTC(2026, 10, 13, 2);
  const line = (n: number, more: Partial<LedgerEntry>) =>
    JSON.stringify({ type: 'entry', entry: entry(n, started + n * 60_000, more) });
  writeFileSync(
    file,
    [
      line(0, { kind: 'promoted', earned: { type: 'package', limit: 2 } }),
      line(1, {
        kind: 'approved',
        outcome: 'Started',
        auto: { type: 'package', promotionId: 'ov-0', promotedBy: 'Mei Lin', promotedAt: '' },
      }),
    ].join('\n'),
  );
  let clock = new Date(started + 3600_000);
  const env = { DF_LEDGER_FILE: file, DF_PEOPLE_FILE: join(tempFolder(), 'none.json') };
  const s = server('LIVE', fakeBridge(() => Promise.reject(new Error('no bridge'))).ask, undefined, [
    // The Audit module follows the log into the database, which the overview reads.
    auditModule(env),
    overviewModule(env, () => clock),
  ]);
  const state = async () => {
    const o = (await (await s.call('/v1/overview/summary')).json()) as Overview;
    return o.types.find((t) => t.id === 'package')?.state;
  };
  assert.equal(await state(), 'promoted');
  clock = new Date(started + 4 * 3600_000); // the same log, three hours after the run began
  assert.equal(await state(), 'earning');
});

test('the lab and its AI agent: MOCK says why there is none; LIVE folds the bridge’s recent steps', async () => {
  const mock = server('MOCK', undefined, undefined, [overviewModule({})]);
  assert.deepEqual(await (await mock.call('/v1/overview/lab')).json(), {
    health: null,
    steps: [],
    words: 'Sample data: no lab and no AI agent here.',
  });
  const run = { threadId: 't-1', runId: 'r-1' };
  const events = [
    { type: 'RUN_STARTED', ...run, timestamp: 1000, what: 'notice.txt' },
    { type: 'STEP_STARTED', ...run, timestamp: 1000, stepName: 'EXTRACT' },
    { type: 'STEP_FINISHED', ...run, timestamp: 3000, stepName: 'EXTRACT' },
    { type: 'RUN_STARTED', threadId: 't-2', runId: 'r-2', timestamp: 4000, what: 'scan.pdf' },
    { type: 'STEP_STARTED', threadId: 't-2', runId: 'r-2', timestamp: 4000, stepName: 'EXTRACT' },
    {
      type: 'RUN_ERROR',
      threadId: 't-2',
      runId: 'r-2',
      timestamp: 5000,
      message: 'Cannot read /Users/someone/.lab/scan.pdf',
    },
  ];
  const fb = fakeBridge(() =>
    fb.calls.at(-1)!.url.endsWith('/api/signin/me')
      ? person('Ben Tan', 'ops')()
      : fb.calls.at(-1)!.url.endsWith('/api/health')
        ? Response.json({
            ok: true,
            mode: 'LAB',
            region: 'ap-southeast-1',
            role: 'df-bridge',
            approval: 'A',
            approver: 'B',
            commandsSent: 3,
          })
        : new Response(
            `retry: 3000\n\n${events.map((e, i) => `id: ${i + 1}\ndata: ${JSON.stringify(e)}\n\n`).join('')}`,
            {
              headers: { 'content-type': 'text/event-stream' },
            },
          ),
  );
  const live = server('LIVE', fb.ask, undefined, [overviewModule({})]);
  const lab = (await (await live.call('/v1/overview/lab', PAGE)).json()) as LabNow;
  assert.deepEqual(lab.health, {
    region: 'ap-southeast-1',
    role: 'df-bridge',
    approval: 'A',
    approver: 'B',
    commandsSent: 3,
  });
  assert.deepEqual(
    lab.steps.map((s) => [s.what, s.step, s.state, s.seconds]),
    [
      ['scan.pdf', 'Reading the notice', 'failed', null],
      ['notice.txt', 'Reading the notice', 'done', 2],
    ],
  );
  // A failed step's words can hold a file path: a signed-out reader gets none; a signed-in person gets them.
  assert.equal(lab.steps[0].note, HIDDEN_ERROR);
  assert.doesNotMatch(JSON.stringify(lab), /Users/);
  const signed = (await (
    await live.call('/v1/overview/lab', { ...PAGE, 'x-df-session': 'ben-token' })
  ).json()) as LabNow;
  assert.match(signed.steps[0].note, /\/Users\/someone\/\.lab\/scan\.pdf/);
  assert.equal(fb.calls.filter((c) => c.url.endsWith('/api/agent/events')).length, 2);
  assert.equal(fb.calls.at(-1)!.url, 'http://127.0.0.1:4401/api/agent/events');
});
