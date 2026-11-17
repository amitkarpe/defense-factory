// The real program and the real listener: `node console/server/index.ts`, asked over a socket.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { SAMPLE_PEOPLE } from './kernel/auth.ts';
import { AUDIT_ACTIONS } from './modules/audit/actions.ts';
import { AUTOMATION_ACTIONS } from './modules/automation/index.ts';
import { NOTICE_ACTIONS } from './modules/notice/index.ts';
import { OPERATIONS_ACTIONS } from './modules/operations/index.ts';
import { OVERVIEW_ACTIONS } from './modules/overview/index.ts';
import { PEOPLE_ACTIONS } from './modules/people/index.ts';
import { PROFILE_ACTIONS } from './modules/profile/index.ts';
import { estateModule } from './modules/estate/index.ts';
import { viewsModule } from './modules/views/index.ts';
import { tempFolder } from './test/store.ts';
import { exitWithin, freePort, pagePortFor, printed, start, type Program } from './test/process.ts';

const INDEX = 'console/server/index.ts';
const running: Program[] = [];
after(async () => {
  await Promise.all(running.map((p) => p.stop()));
});

async function boot(env: Record<string, string> = {}, at?: number) {
  const port = at ?? (await freePort());
  const page = pagePortFor(port);
  const ports = {
    DF_CONSOLE_SERVER_PORT: String(port),
    DF_CONSOLE_PORT: String(page),
    DF_CONSOLE_DIR: join(tempFolder(), 'data'),
  };
  const program = start(INDEX, { ...ports, ...env });
  running.push(program);
  await printed(program, /Console server ready on 127\.0\.0\.1:\d+ \((MOCK|LIVE)\)/);
  return { program, port, ports, url: `http://127.0.0.1:${port}`, origin: `http://127.0.0.1:${page}` };
}

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}
/** A request with headers that a browser would never let a page set, such as Host. */
function raw(
  port: number,
  options: { method?: string; path: string; headers?: Record<string, string>; chunks?: string[] },
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, ...options }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += String(chunk)));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    // The server may answer and close while this side still writes a large body. Then there is no status to read.
    req.on('error', (error: NodeJS.ErrnoException) =>
      ['ECONNRESET', 'EPIPE'].includes(error.code ?? '')
        ? resolve({ status: 0, headers: {}, body: '' })
        : reject(error),
    );
    for (const chunk of options.chunks ?? []) req.write(chunk);
    req.end();
  });
}
/** True when something accepts a connection there. */
const listens = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 1000 });
    const end = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => end(true));
    socket.once('error', () => end(false));
    socket.once('timeout', () => end(false));
  });

test('A11 (start): a mode that is not exactly MOCK or LIVE stops the start', async () => {
  for (const mode of ['live', 'PROD', '', 'LIVE ']) {
    const port = await freePort();
    const program = start(INDEX, {
      DF_CONSOLE_MODE: mode,
      DF_CONSOLE_SERVER_PORT: String(port),
      DF_CONSOLE_PORT: String(pagePortFor(port)),
    });
    running.push(program);
    assert.equal(await exitWithin(program), 1, `DF_CONSOLE_MODE=${JSON.stringify(mode)}`);
    assert.match(program.output(), /^STOP: DF_CONSOLE_MODE must be MOCK or LIVE, exactly\./m);
    assert.match(program.output(), /The console server did not start\.$/m);
    assert.doesNotMatch(program.output(), /ready/);
    assert.equal(await listens('127.0.0.1', port), false);
  }
});

test('a MOCK server answers the console page only, on this Mac only', async (t) => {
  const s = await boot();
  const host = `127.0.0.1:${s.port}`;

  const meta = await fetch(`${s.url}/v1/meta`);
  assert.equal(meta.status, 200);
  assert.equal(meta.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await meta.json(), {
    mode: 'MOCK',
    actor: { name: 'This Mac', role: 'reader' },
    policy: {
      ...AUDIT_ACTIONS,
      ...AUTOMATION_ACTIONS,
      ...NOTICE_ACTIONS,
      ...OPERATIONS_ACTIONS,
      ...OVERVIEW_ACTIONS,
      ...PEOPLE_ACTIONS,
      ...PROFILE_ACTIONS,
      ...viewsModule.actions,
      ...estateModule.actions,
    },
    modules: [
      'audit',
      'automation',
      'notice',
      'operations',
      'overview',
      'people',
      'profile',
      'views',
      'estate',
    ],
    people: SAMPLE_PEOPLE,
    signedIn: false,
    followedAt: null,
  });
  assert.equal(
    (await raw(s.port, { path: '/v1/meta', headers: { host: `localhost:${s.port}` } })).status,
    200,
  );

  // Another site's name that points at this Mac (DNS rebinding): the Host is not ours.
  const rebind = await raw(s.port, { path: '/v1/meta', headers: { host: `evil.example:${s.port}` } });
  assert.equal(rebind.status, 403);
  assert.deepEqual(JSON.parse(rebind.body), { error: 'Not allowed.' });
  // Another site's page in the same browser.
  const other = await raw(s.port, { path: '/v1/meta', headers: { host, origin: 'http://evil.example' } });
  assert.equal(other.status, 403);
  assert.equal(other.headers['access-control-allow-origin'], undefined);

  // The console page may ask first; it is named in the answer, and no other origin is.
  const ask = (origin: string) =>
    raw(s.port, {
      method: 'OPTIONS',
      path: '/v1/meta',
      headers: { host, origin, 'access-control-request-method': 'POST' },
    });
  const ok = await ask(s.origin);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers['access-control-allow-origin'], s.origin);
  assert.equal((await ask('http://evil.example')).status, 403);

  // Too much data, with a stated length and without one. The exact 413 is asserted in authority.test.ts.
  // On a real socket the server may close before this side has sent everything: 413, or no answer (0). Never accepted.
  const page = { host, 'x-df-console': 'page', 'content-type': 'application/json' };
  const big = 'x'.repeat(1024 * 1024 + 1);
  const stated = { ...page, 'content-length': String(big.length) };
  for (const headers of [stated, page]) {
    const answer = await raw(s.port, { method: 'POST', path: '/v1/meta', headers, chunks: [big] });
    assert.ok([413, 0].includes(answer.status), `a large body got ${answer.status}`);
  }
  assert.equal(
    (await raw(s.port, { method: 'POST', path: '/v1/meta', headers: page, chunks: ['{}'] })).status,
    404,
  );

  // The listener is on the loopback address only.
  const outside = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && !i.internal && i.family === 'IPv4');
  if (outside) assert.equal(await listens(outside.address, s.port), false, 'the network cannot reach it');
  else t.diagnostic('This Mac has no network address now: "not reachable from the network" was not checked.');

  // A second server on the same port stops with the same words.
  const second = start(INDEX, s.ports);
  running.push(second);
  assert.equal(await exitWithin(second), 1);
  assert.match(second.output(), /^STOP: .*The console server did not start\.$/m);

  assert.equal(await s.program.stop(), 0, 'it stops cleanly when asked');
});

test('a MOCK preview with DF_CONSOLE_NAME answers to that name too, and LIVE refuses the setting', async () => {
  const s = await boot({ DF_CONSOLE_NAME: 'df.localhost' });
  const page = `http://df.localhost:${pagePortFor(s.port)}`;
  const named = await raw(s.port, {
    path: '/v1/meta',
    headers: { host: `df.localhost:${s.port}`, origin: page },
  });
  assert.equal(named.status, 200);
  assert.equal(named.headers['access-control-allow-origin'], page);
  // Only that one name: another name under .localhost, and any other site, are refused as before.
  for (const host of [`ef.localhost:${s.port}`, `evil.example:${s.port}`, 'df.localhost']) {
    assert.equal((await raw(s.port, { path: '/v1/meta', headers: { host } })).status, 403, host);
  }
  const other = { host: `df.localhost:${s.port}`, origin: 'http://ef.localhost' };
  assert.equal((await raw(s.port, { path: '/v1/meta', headers: other })).status, 403);
  // A server without the setting does not know the name.
  const plain = await boot();
  const unknown = { host: `df.localhost:${plain.port}` };
  assert.equal((await raw(plain.port, { path: '/v1/meta', headers: unknown })).status, 403);

  // LIVE never takes a name: the program stops before it listens.
  const port = await freePort();
  const live = start(INDEX, {
    DF_CONSOLE_MODE: 'LIVE',
    DF_CONSOLE_NAME: 'df.localhost',
    DF_CONSOLE_SERVER_PORT: String(port),
    DF_CONSOLE_PORT: String(pagePortFor(port)),
    DF_CONSOLE_DIR: join(tempFolder(), 'data'),
  });
  running.push(live);
  assert.equal(await exitWithin(live), 1);
  assert.match(live.output(), /DF_CONSOLE_NAME is for a MOCK preview only\./);
  assert.equal(await listens('127.0.0.1', port), false);
});

test('a LIVE server with no bridge: the reader reads, and a session token gets 503', async () => {
  // A bridge port with nothing behind it. The start refuses a bridge on a console port, so it is set to be clear of them.
  const port = await freePort();
  const s = await boot(
    { DF_CONSOLE_MODE: 'LIVE', DF_BRIDGE_PORT: String(port > 60000 ? port - 20 : port + 20) },
    port,
  );
  const meta = await fetch(`${s.url}/v1/meta`, { headers: { 'x-df-person': 'Mei Lin' } });
  // The time of the last follow depends on the lab's log on this Mac: it is checked in the Audit tests.
  assert.deepEqual(
    { ...(await meta.json()), followedAt: 0 },
    {
      mode: 'LIVE',
      actor: { name: 'This Mac', role: 'reader' },
      policy: {
        ...AUDIT_ACTIONS,
        ...AUTOMATION_ACTIONS,
        ...NOTICE_ACTIONS,
        ...OPERATIONS_ACTIONS,
        ...OVERVIEW_ACTIONS,
        ...PEOPLE_ACTIONS,
        ...PROFILE_ACTIONS,
        ...viewsModule.actions,
        ...estateModule.actions,
      },
      modules: [
        'audit',
        'automation',
        'notice',
        'operations',
        'overview',
        'people',
        'profile',
        'views',
        'estate',
      ],
      people: [],
      signedIn: false,
      followedAt: 0,
    },
  );
  const signed = await fetch(`${s.url}/v1/meta`, { headers: { 'x-df-session': 'some-token' } });
  assert.equal(signed.status, 503);
  assert.match(((await signed.json()) as { error: string }).error, /^Cannot check who you are/);
  assert.equal((await fetch(`${s.url}/v1/meta?mode=MOCK`)).status, 400);
});

test('backup, check and restore by hand, while the server runs', async () => {
  const s = await boot();
  const env = { DF_CONSOLE_DIR: s.ports.DF_CONSOLE_DIR };
  const cli = async (...args: string[]) => {
    const program = start('console/server/cli.ts', env, args);
    running.push(program);
    return { code: await exitWithin(program), text: program.output() };
  };
  const out = join(tempFolder(), 'backups', 'monday.backup');
  const restored = join(tempFolder(), 'restored.sqlite');

  const live = join(env.DF_CONSOLE_DIR, 'console-mock.sqlite');
  assert.deepEqual(await cli('check'), {
    code: 0,
    text: `ok: ${live} passed the check. The audit lines are unbroken.\n`,
  });
  const backup = await cli('backup', out);
  assert.equal(backup.code, 0, backup.text);
  assert.equal(statSync(out).mode & 0o777, 0o600);
  const restore = await cli('restore', out, restored);
  assert.deepEqual(restore, {
    code: 0,
    text: `ok: ${restored} passed the check. The audit lines are unbroken.\n`,
  });

  // A second backup to the same name, a file that is not a database, and a wrong word: each stops with a reason.
  const twice = await cli('backup', out);
  assert.equal(twice.code, 1);
  assert.match(twice.text, /^STOP: .*exists already/m);
  const wrong = await cli('check', 'console/package.json');
  assert.equal(wrong.code, 1);
  assert.match(wrong.text, /^STOP: .*cannot be read as a console database/m);
  assert.equal((await cli('delete')).code, 2);
  // The server went on through all of it.
  assert.equal((await fetch(`${s.url}/v1/meta`)).status, 200);
});
