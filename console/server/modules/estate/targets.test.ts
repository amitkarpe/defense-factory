// Goal D M3 (Issue #172): two bridge targets. No AWS and no real bridge: a stand-in answers by address.
// A command is routed by target, an unknown target is a 400 and is never sent to the default, a bridge that fails
// is "Not checked" while the other stays, and the config maps a target name to its lab row's bridge.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../../config.ts';
import { bridgePort } from '../../kernel/bridge.ts';
import { PAGE, server } from '../../test/app.ts';
import { operationsModule } from '../operations/index.ts';
import { estateModule } from './index.ts';
import { liveRun } from './targets.ts';

const TARGETS = [
  { name: 'lab', bridgeUrl: 'http://127.0.0.1:4431' },
  { name: 'amit', bridgeUrl: 'http://127.0.0.1:4471' },
];
const answers: Record<string, unknown> = {
  '4431/api/health': { ok: true, region: 'ap-southeast-1' },
  '4431/api/servers': {
    servers: [
      { name: 'web', findings: 2 },
      { name: 'db', findings: 0 },
    ],
  },
  '4431/api/ledger': { entries: [{ at: '2026-11-20T01:00:00Z', who: 'Mei', what: 'fixed web' }] },
  '4471/api/health': { ok: true, region: 'ap-southeast-1' },
  '4471/api/servers': { servers: [] },
  '4471/api/ledger': { entries: [] },
};
/** A stand-in for both bridges, by port and path. `down`: ports that refuse. */
function bridges(down: string[] = []) {
  const calls: { port: string; path: string; method?: string; body?: string }[] = [];
  const ask = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    calls.push({ port: u.port, path: u.pathname, method: init?.method, body: init?.body as string });
    if (down.includes(u.port)) throw new Error('refused');
    if (u.pathname === '/api/signin/me')
      return Response.json({ name: 'Mei Tan', role: 'manager', email: null });
    const found = answers[`${u.port}${u.pathname}`];
    return found ? Response.json(found) : Response.json({ ok: true });
  }) as typeof fetch;
  return { ask, calls };
}

test('the default target is the first; at() routes by name; an unknown target is a 400, never the default', async () => {
  const b = bridges();
  const bridge = bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: b.ask })(undefined);
  assert.deepEqual(bridge.targets, ['lab', 'amit']);
  await bridge.health();
  await bridge.at('amit').health();
  assert.deepEqual(
    b.calls.map((c) => c.port),
    ['4431', '4471'],
  );
  assert.throws(() => bridge.at('nope'), { status: 400 });
  assert.equal(b.calls.length, 2, 'nothing was sent for the unknown target');
});

test('LIVE: each target is read apart, and a bridge that refuses is Not checked while the other stays', async () => {
  const ok = await liveRun(
    bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: bridges().ask })(undefined),
  );
  assert.equal(ok.badge, 'LIVE');
  const [lab, amit] = ok.targets;
  assert.deepEqual([lab.state, lab.counts], ['checked', { fail: 1, pass: 1 }]);
  assert.deepEqual([amit.state, amit.counts], ['checked', { fail: 0, pass: 0 }]);
  assert.ok(lab.audit.includes('lab: 2026-11-20T01:00:00Z Mei: fixed web'), 'the target name is in front');

  const down = await liveRun(
    bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: bridges(['4471']).ask })(
      undefined,
    ),
  );
  assert.equal(down.targets[0].state, 'checked');
  const gone = down.targets[1];
  assert.deepEqual([gone.state, gone.counts, gone.findings], ['not-checked', null, []]);
  assert.match(gone.reason, /did not answer/);

  // One target only: the lines carry no target name in front.
  const one = await liveRun(bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, fetch: bridges().ask })(undefined));
  assert.ok(one.targets[0].audit.includes('2026-11-20T01:00:00Z Mei: fixed web'));
});

test('a command carries a target: an unknown target is a 400 and nothing is stored or sent; a second account bridge is sent no command', async () => {
  const b = bridges();
  const s = server('LIVE', b.ask, undefined, [estateModule, operationsModule()], TARGETS);
  const ask = (target: string | undefined, key: string) =>
    s.call(
      '/v1/operations/commands/rule-check',
      { ...PAGE, 'x-df-session': 'tok', 'idempotency-key': key.padEnd(20, 'x') },
      { method: 'POST', body: JSON.stringify({ input: {}, ...(target ? { target } : {}) }) },
    );
  const before = b.calls.length;
  const bad = await ask('nope', 'unknown');
  assert.equal(bad.status, 400);
  assert.equal(
    b.calls
      .slice(before)
      .some((c) => c.path === '/api/rules/check' || (c.method === 'POST' && c.path !== '/api/signin/me')),
    false,
  );

  // A session is one bridge's memory: a command for a second account is stopped in the console (the command ends as
  // refused) and nothing at all is sent to that bridge. Its own console, signed in there, makes the change.
  const amit = await ask('amit', 'to-amit');
  assert.equal(amit.status, 200);
  assert.equal(
    b.calls.filter((c) => c.method === 'POST' && c.path !== '/api/signin/me' && c.port === '4471').length,
    0,
  );

  const dflt = await ask(undefined, 'to-default');
  assert.equal(dflt.status, 200);
  assert.deepEqual(
    b.calls.filter((c) => c.method === 'POST' && c.path !== '/api/signin/me').map((c) => c.port),
    ['4431'],
  );
});

test('config: DF_TARGETS maps a target to its lab row; no setting is one target; bad settings are refused', () => {
  const table = JSON.parse(
    JSON.stringify({
      default: 'main',
      maxStacks: 4,
      ttlHours: 3,
      labs: {
        main: { page: 4430, bridge: 4431, console: 4437, consoleServer: 4438 },
        amit: { page: 4470, bridge: 4471, console: 4477, consoleServer: 4478 },
      },
    }),
  );
  const env = { DF_CONSOLE_MODE: 'LIVE', DF_LAB_NAME: 'main' };
  assert.deepEqual(readConfig(env, table).targets, [{ name: 'main', bridgeUrl: 'http://127.0.0.1:4431' }]);
  assert.deepEqual(readConfig({ ...env, DF_TARGETS: 'lab=main,amit=amit' }, table).targets, TARGETS);
  assert.throws(() => readConfig({ ...env, DF_TARGETS: 'lab=main,x=nope' }, table), /no lab row "nope"/);
  assert.throws(() => readConfig({ ...env, DF_TARGETS: 'lab=main,lab=amit' }, table), /twice/);
  assert.throws(() => readConfig({ ...env, DF_TARGETS: 'Lab Main' }, table), /DF_TARGETS must look like/);
  assert.throws(() => readConfig({ DF_LAB_NAME: 'main', DF_TARGETS: 'lab=main' }, table), /LIVE only/);
});

test('a second account: no session token goes to its bridge, and a change there is refused (P1 on #528)', async () => {
  const b = bridges();
  const bridge = bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: b.ask })(
    'token-of-lab',
  );
  await bridge.at('amit').health();
  await bridge.health();
  const seen: Record<string, string | undefined> = {};
  const ask = (async (url: string | URL | Request, init?: RequestInit) => {
    seen[new URL(String(url)).port] = (init?.headers as Record<string, string>)['x-df-session'];
    return Response.json({ ok: true });
  }) as typeof fetch;
  const two = bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: ask })('token-of-lab');
  await two.health();
  await two.at('amit').health();
  assert.deepEqual(seen, { '4431': 'token-of-lab', '4471': undefined });
  assert.throws(() => two.at('amit').post('restart' as never, {}), { status: 409 });
});

test('LIVE: an unscanned server makes its account Not checked, never a PASS (P1 on #528)', async () => {
  const ask = (async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.port === '4471' && u.pathname === '/api/servers')
      return Response.json({ servers: [{ name: 'new', findings: 0, scanned: false }] });
    const found = answers[`${u.port}${u.pathname}`];
    return found ? Response.json(found) : Response.json({ ok: true });
  }) as typeof fetch;
  const run = await liveRun(
    bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: ask })(undefined),
  );
  assert.equal(run.targets[0].state, 'checked');
  assert.deepEqual([run.targets[1].state, run.targets[1].findings], ['not-checked', []]);
  assert.match(run.targets[1].reason, /not scanned yet/);
});

test('LIVE: no read but health starts on an account whose health failed (P1 on #528)', async () => {
  const b = bridges();
  const wrong = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.port === '4471' && u.pathname === '/api/health') {
      b.calls.push({ port: u.port, path: u.pathname });
      return Response.json({ error: 'Wrong account.' }, { status: 403 });
    }
    return b.ask(url, init);
  }) as typeof fetch;
  const run = await liveRun(
    bridgePort({ bridgeUrl: TARGETS[0].bridgeUrl, targets: TARGETS, fetch: wrong })(undefined),
  );
  assert.equal(run.targets[1].state, 'not-checked');
  assert.deepEqual(
    b.calls.filter((c) => c.port === '4471').map((c) => c.path),
    ['/api/health'],
  );
});
