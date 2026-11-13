// The Automation module (docs/foundation/M2.md, slice 1). The old side is the bridge's own `readAll`, read as the
// old Earned and Fleet routes read it, on five fixture logs. Then MOCK, and the authority of the two lists.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { FixTypeRow, FleetRow, PromoteRow } from '../../../contract/automation.ts';
import { earnedRecord } from '../../../../app/src/core/earned.ts';
import { fleetSettings, windowText } from '../../../../app/src/core/fleet.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import type { Page } from '../../kernel/list.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { auditModule } from '../audit/index.ts';
import { mockText } from '../audit/mock.ts';
import { automationModule, fleetRows, typeRows } from './index.ts';

// The bridge reads the path of its log once, when it is loaded. So the path is set first.
const FILE = join(tempFolder(), 'ledger.jsonl');
process.env.DF_LEDGER_FILE = FILE;
const bridge = (await import(new URL('../../../../bridge/ledger.ts', import.meta.url).href)) as {
  LEDGER_FILE: string;
  readAll(): LedgerEntry[];
};
assert.equal(bridge.LEDGER_FILE, FILE);

let calls = 0;
const noBridge = () =>
  fakeBridge(() => {
    calls += 1;
    return Promise.reject(new Error('no bridge in this test'));
  });
// LIVE: the Audit module follows the log into the database, which the lists read (M3 slice 3).
const ENV = { DF_LEDGER_FILE: FILE };
const live = () => server('LIVE', noBridge().ask, undefined, [auditModule(ENV), automationModule()]);
const mock = () => server('MOCK', undefined, undefined, [automationModule()]);
type Lab = ReturnType<typeof live>;
async function data<T>(s: Lab, path: string): Promise<T[]> {
  const r = await s.call(path);
  assert.equal(r.status, 200, path);
  return ((await r.json()) as Page<T>).data;
}

const line = (n: number, more: Partial<LedgerEntry>): string =>
  JSON.stringify({
    type: 'entry',
    entry: {
      id: `fx-${n}`,
      at: new Date(Date.UTC(2026, 10, 1) + n * 60_000).toISOString(),
      mode: 'LAB',
      who: 'Mei Lin',
      what: 'Fleet',
      outcome: 'Set.',
      ...more,
    },
  });
const LAB = mockText(1200).replaceAll('"mode":"MOCK"', '"mode":"LAB"');
const FIXTURES: Record<string, string | null> = {
  missing: null,
  empty: '',
  'generated lab lines': LAB,
  'fleet settings, the newest wins': [
    line(1, { kind: 'fleet-setting', fleet: { batchSize: 2 } }),
    line(2, { kind: 'fleet-setting', fleet: { window: { start: 22, end: 4 } }, who: 'Ben Tan' }),
    line(3, { kind: 'fleet-setting', fleet: { batchSize: 3 } }),
    line(4, { kind: 'fleet-setting', fleet: { batchSize: 9 } }),
    line(5, { kind: 'fleet-setting', fleet: { batchSize: 4 }, mode: 'MOCK' }),
  ].join('\n'),
  'a promotion and a demotion': [
    LAB,
    line(10, { kind: 'promoted', what: 'Package update, no restart', earned: { type: 'package', limit: 2 } }),
    line(11, { kind: 'demoted', what: 'Rule fixes', earned: { type: 'rule-fix', why: 'stopped' } }),
  ].join('\n'),
};

test('the new lists equal the old routes, on five fixture logs', async () => {
  for (const [name, text] of Object.entries(FIXTURES)) {
    if (text === null) rmSync(FILE, { force: true });
    else writeFileSync(FILE, text);
    const s = live();
    const old = bridge.readAll();
    const types = await data<FixTypeRow>(s, '/v1/automation/types');
    const fleet = await data<FleetRow>(s, '/v1/automation/fleet');
    // The old Earned route: earnedRecord(readAll()). The rows carry the same record, in the same order.
    assert.deepEqual(types, typeRows(old, false), name);
    assert.deepEqual(
      types.map((t) => [t.id, t.streak]),
      earnedRecord(old).map((t) => [t.id, t.streak]),
      name,
    );
    // The old Fleet route: fleetSettings(readAll(), "LAB").
    const settings = fleetSettings(old, 'LAB');
    assert.equal(
      fleet[0].value,
      `${settings.batchSize} server${settings.batchSize === 1 ? '' : 's'} at a time`,
      name,
    );
    assert.equal(fleet[1].value, windowText(settings.window), name);
    assert.deepEqual(fleet, fleetRows(old, 'LAB'), name);
  }
  // The last fleet fixture: a size that is not allowed, and a mock line, are not the setting.
  writeFileSync(FILE, FIXTURES['fleet settings, the newest wins']!);
  const fleet = await data<FleetRow>(live(), '/v1/automation/fleet');
  assert.deepEqual(
    fleet.map((f) => [f.value, f.who]),
    [
      ['3 servers at a time', 'Mei Lin'],
      ['22:00 to 04:00 Singapore time', 'Ben Tan'],
    ],
  );
  assert.equal(calls, 0, 'a reader asks no bridge');
});

test('the record follows the clock: an automatic run with no result ends its promotion after three hours', async () => {
  const run = line(20, {
    kind: 'approved',
    auto: { type: 'package', promotionId: 'fx-10', promotedBy: 'Mei Lin', promotedAt: '' },
  });
  writeFileSync(
    FILE,
    [line(10, { kind: 'promoted', earned: { type: 'package', limit: 2 } }), run].join('\n'),
  );
  const started = Date.parse((JSON.parse(run) as { entry: LedgerEntry }).entry.at);
  let clock = new Date(started + 3600_000);
  const s = server('LIVE', noBridge().ask, undefined, [auditModule(ENV), automationModule(() => clock)]);
  const state = async () => (await data<FixTypeRow>(s, '/v1/automation/types'))[0];
  assert.equal((await state()).state, 'promoted');
  // The same log, four hours later: the old route says the promotion ended, and so does the new list.
  clock = new Date(started + 4 * 3600_000);
  assert.equal(earnedRecord(bridge.readAll(), clock)[0].promoted, undefined);
  const now = await state();
  assert.equal(now.state, 'earning');
  assert.match(now.demoted, /did not finish/);
  assert.deepEqual(
    await data<FixTypeRow>(s, '/v1/automation/types'),
    typeRows(bridge.readAll(), false, clock),
  );
});

test("MOCK: the old card's sample record, and the settings of the generated lines", async () => {
  writeFileSync(FILE, line(1, { kind: 'fleet-setting', fleet: { batchSize: 1 } }));
  const s = mock();
  const types = await data<FixTypeRow>(s, '/v1/automation/types');
  assert.deepEqual(
    types.map((t) => [t.id, t.state]),
    [
      ['package', 'ready'],
      ['package-restart', 'never'],
      ['weekly-patch', 'earning'],
      ['monthly-image', 'earning'],
      ['rule-fix', 'earning'],
    ],
  );
  assert.equal(types[0].timing, 'No scanner runs on sample data.');
  // A MOCK server never reads the lab's log: the lab line of 1 server is not its setting.
  const fleet = await data<FleetRow>(s, '/v1/automation/fleet');
  assert.notEqual(fleet[0].value, '1 server at a time');
  const facets = await (await s.call('/v1/automation/types/facets')).json();
  assert.deepEqual(facets.facets.state, [
    { value: 'Always waits for Approve', count: 1 },
    { value: 'Clean record', count: 1 },
    { value: 'Earning', count: 3 },
  ]);
});

test('the lists only read: one command (promote), and a filter or sort the list does not have is refused', async () => {
  const s = mock();
  assert.equal((await s.call('/v1/automation/types?state=Earning')).status, 200);
  assert.equal((await s.call('/v1/automation/types?kind=x')).status, 400);
  assert.equal((await s.call('/v1/automation/fleet?sort=who')).status, 400);
  assert.equal((await s.call('/v1/automation/commands/demote', PAGE, post('{}'))).status, 404);
  // LIVE: the promote command is not open; the old page still promotes in the lab.
  const live = server('LIVE', fakeBridge(person('Ben Tan', 'ops')).ask, undefined, [automationModule()]);
  const headers = { ...PAGE, 'x-df-session': 'ben-token', 'idempotency-key': 'promote-key-live-0001' };
  const r = await live.call('/v1/automation/commands/promote', headers, post('{"input":{"type":"package"}}'));
  assert.equal(r.status, 409);
});

test('MOCK: promote a fix type. One person asks, a second person decides, and the type shows it', async () => {
  const s = server('MOCK', undefined, undefined, [automationModule()]);
  let n = 0;
  const as = (name: string) => ({
    ...PAGE,
    'x-df-person': encodeURIComponent(name),
    'idempotency-key': `promote-key-${String(++n).padStart(4, '0')}`,
  });
  const send = async (path: string, who: string, body: unknown) => {
    const r = await s.call(path, as(who), post(JSON.stringify(body)));
    return {
      status: r.status,
      data: (await r.json()) as { command?: { id: string; state: string }; error?: string },
    };
  };
  const ask = (who: string, type: string) =>
    send('/v1/automation/commands/promote', who, { input: { type } });
  const decide = (who: string, id: string) => send('/v1/automation/approvals/promote', who, { command: id });
  const typeState = async () =>
    ((await (await s.call('/v1/automation/types?limit=200')).json()) as Page<FixTypeRow>).data.find(
      (t) => t.id === 'package',
    );

  assert.equal(
    (
      await s.call(
        '/v1/automation/commands/promote',
        { ...PAGE, 'idempotency-key': 'promote-key-reader' },
        post('{"input":{"type":"package"}}'),
      )
    ).status,
    403,
    'the reader may not ask',
  );
  assert.equal((await ask('Ben Tan', 'package-restart')).status, 400, 'a type that always waits');
  assert.equal((await ask('Ben Tan', 'weekly-patch')).status, 400, 'a type with no clean record');
  const asked = await ask('Ben Tan', 'package');
  assert.equal(asked.data.command?.state, 'asked');
  const id = asked.data.command!.id;
  assert.equal((await typeState())?.state, 'ready', 'asking changes nothing');
  assert.equal((await decide('Asha Rao', id)).status, 403, 'ops may not decide');
  // A manager who asks cannot decide her own request either.
  const own = await ask('Mei Lin', 'package');
  assert.equal((await decide('Mei Lin', own.data.command!.id)).status, 403);
  const done = await decide('Dev Kumar', id);
  assert.equal(done.status, 200);
  assert.equal(done.data.command?.state, 'done');
  const row = await typeState();
  assert.equal(row?.state, 'promoted');
  assert.equal(row?.promoted, 'Promoted by a second look: Ben Tan asked, Dev Kumar decided.');
  const requests = ((await (await s.call('/v1/automation/requests')).json()) as Page<PromoteRow>).data;
  assert.deepEqual(requests.map((r) => [r.askedBy, r.stateText, r.decidedBy]).sort(), [
    ['Ben Tan', 'Promoted', 'Dev Kumar'],
    ['Mei Lin', 'Waits for a second person', ''],
  ]);
  assert.equal(
    (await decide('Dev Kumar', id)).data.command?.state,
    'done',
    'the same approval again only reads',
  );
});
