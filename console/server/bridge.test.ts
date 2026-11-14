// LIVE "who acts" against the real old bridge (bridge/server.ts), not a stand-in.
// The bridge runs with its own files in a temporary folder and a fake Cognito. No AWS: the only routes used are sign-in.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ROOT } from '../contract/source.ts';
import { authFor, bridgeSession, Refusal } from './kernel/auth.ts';
import { createApp } from './kernel/http.ts';
import { demoModule } from './test/demo.ts';
import { tempStore } from './test/store.ts';
import { freePort, pagePortFor, printed, start, type Program } from './test/process.ts';

const CLIENT = 'fakeclient0000';
// Test values for the fake Cognito. They open nothing.
const USERS = { 'asha@example.test': 'Asha-pass-1234', 'mei@example.test': 'Mei-pass-5678' };
const PEOPLE = [
  { name: 'Asha Rao', role: 'ops', email: 'asha@example.test' },
  { name: 'Mei Tan', role: 'manager', email: 'mei@example.test' },
];

const dir = mkdtempSync(join(tmpdir(), 'df-console-bridge-'));
const running: Program[] = [];
after(async () => {
  await Promise.all(running.map((p) => p.stop()));
  rmSync(dir, { recursive: true, force: true });
});

test('LIVE asks the real bridge who the session is', async () => {
  assert.ok(
    existsSync(join(ROOT, 'bridge/node_modules')),
    'Run "npm ci" in bridge/ first (./ci.sh does it).',
  );
  writeFileSync(join(dir, 'people.json'), JSON.stringify({ people: PEOPLE }));
  writeFileSync(join(dir, 'cognito.json'), JSON.stringify({ clientId: CLIENT, region: 'ap-southeast-1' }));

  const cognito = start('lab/tools/fake-cognito.ts', {
    FAKE_COGNITO_PORT: '0',
    FAKE_COGNITO_CLIENT: CLIENT,
    FAKE_COGNITO_USERS: JSON.stringify(USERS),
  });
  running.push(cognito);
  const [, cognitoUrl] = await printed(cognito, /fake Cognito at (http:\/\/127\.0\.0\.1:\d+\/)/);

  const port = await freePort();
  const bridge = start('bridge/server.ts', {
    HOME: dir, // every default file of the bridge is inside the temporary folder
    DF_BRIDGE_PORT: String(port),
    DF_PAGE_PORT: String(pagePortFor(port)),
    DF_PEOPLE_FILE: join(dir, 'people.json'),
    DF_PASSKEY_FILE: join(dir, 'passkeys.json'),
    DF_LEDGER_FILE: join(dir, 'ledger.jsonl'),
    DF_COGNITO_FILE: join(dir, 'cognito.json'),
    DF_COGNITO_ENDPOINT: cognitoUrl,
    DF_AWS_COMMAND: '/usr/bin/false', // an AWS call cannot work, if one were ever made
  });
  running.push(bridge);
  await printed(bridge, /bridge ready on/);
  const bridgeUrl = `http://127.0.0.1:${port}`;

  const toBridge = async (
    path: string,
    body: object,
  ): Promise<{ status: number; data: Record<string, unknown> }> => {
    const r = await fetch(`${bridgeUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-defense-factory': 'page' },
      body: JSON.stringify(body),
    });
    return { status: r.status, data: (await r.json()) as Record<string, unknown> };
  };
  const signIn = async (email: keyof typeof USERS): Promise<string> => {
    const { status, data } = await toBridge('/api/signin/password', { email, password: USERS[email] });
    assert.equal(status, 200, JSON.stringify(data));
    return String(data.token);
  };
  const mei = await signIn('mei@example.test');
  const asha = await signIn('asha@example.test');

  // The port by itself.
  const auth = bridgeSession({ bridgeUrl });
  const who = (headers: Record<string, string>) => auth.actor((name) => headers[name]);
  assert.deepEqual(await who({ 'x-df-session': mei }), { name: 'Mei Tan', role: 'manager' });
  assert.deepEqual(await who({ 'x-df-session': asha, 'x-df-person': 'Mei Tan' }), {
    name: 'Asha Rao',
    role: 'ops',
  });
  assert.deepEqual(await who({ 'x-df-person': 'Mei Tan' }), { name: 'This Mac', role: 'reader' });
  const refused = async (headers: Record<string, string>): Promise<number> =>
    who(headers).then(
      () => 0,
      (e) => (e instanceof Refusal ? e.status : -1),
    );
  assert.equal(await refused({ 'x-df-session': 'not-a-token' }), 401);
  assert.equal(await refused({ 'x-df-session': mei.slice(0, -1) }), 401);

  // The whole server, through HTTP: the role check uses the person that the bridge named.
  const demo = demoModule();
  const host = '127.0.0.1:4408';
  const { app } = createApp({
    mode: 'LIVE',
    auth,
    modules: [demo.module],
    hosts: [host],
    origins: ['http://127.0.0.1:4407'],
    store: tempStore('LIVE', [demo.module]),
    label: 'TEST',
  });
  const get = async (path: string, token?: string) =>
    app.request(`http://${host}${path}`, { headers: { host, ...(token ? { 'x-df-session': token } : {}) } });
  assert.equal((await get('/v1/demo/manage', mei)).status, 200);
  assert.equal((await get('/v1/demo/manage', asha)).status, 403);
  assert.equal((await get('/v1/demo/work', asha)).status, 200);
  assert.equal((await get('/v1/demo/work')).status, 403);
  assert.equal(demo.ran(), 2);

  // M3 slice 1: the console's own sign-in. The bridge checks the password; the page gets a cookie, never the token.
  const page = { host, 'x-df-console': 'page', 'content-type': 'application/json' };
  const send = (path: string, body: object, cookie?: string) =>
    app.request(`http://${host}${path}`, {
      method: 'POST',
      headers: { ...page, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    });
  // M5 slice 6: a new passkey needs the one-time code. With none, the bridge's own words come through, and no cookie.
  for (const step of ['enrol-challenge', 'register']) {
    const r = await send(`/v1/session/${step}`, { name: 'Asha Rao', code: 'WRONG-CODE-0000' });
    assert.equal(r.status, 403, step);
    assert.match(((await r.json()) as { error: string }).error, /code/, step);
    assert.equal(r.headers.get('set-cookie'), null);
  }
  const wrong = await send('/v1/session/password', { email: 'mei@example.test', password: 'not-it' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get('set-cookie'), null);
  const signedIn = await send('/v1/session/password', {
    email: 'mei@example.test',
    password: USERS['mei@example.test'],
  });
  assert.equal(signedIn.status, 200);
  const answer = (await signedIn.json()) as Record<string, unknown>;
  assert.equal(answer.name, 'Mei Tan');
  assert.equal('token' in answer, false);
  const set = signedIn.headers.get('set-cookie') ?? '';
  // The cookie's name has this server's port, and it holds only the console's own id, never the bridge's token.
  assert.match(set, /^df_console_session_4408=[\w-]{43}; Max-Age=28800; Path=\/; HttpOnly; SameSite=Strict$/);
  const cookie = set.split(';')[0];
  // A real token of the bridge, for the forged cookie below.
  const bridgeToken = (
    await toBridge('/api/signin/password', { email: 'mei@example.test', password: USERS['mei@example.test'] })
  ).data.token as string;
  const meta = async (c: string) => app.request(`http://${host}/v1/meta`, { headers: { host, cookie: c } });
  const signedMeta = (await (await meta(cookie)).json()) as { actor: unknown; signedIn: boolean };
  assert.deepEqual(signedMeta.actor, { name: 'Mei Tan', role: 'manager' });
  assert.equal(signedMeta.signedIn, true);
  // A bridge token in the cookie, or the cookie of another port, is nobody: the reader.
  for (const forged of [`df_console_session_4408=${bridgeToken}`, cookie.replace('_4408=', '_4409=')]) {
    const r = (await (await meta(forged)).json()) as { actor: unknown; signedIn: boolean };
    assert.deepEqual(
      [r.actor, r.signedIn],
      [{ name: 'This Mac', role: 'reader' }, false],
      forged.slice(0, 24),
    );
  }
  // Signing out ends the bridge's session: the old cookie is then refused and cleared.
  const out = await send('/v1/session/out', {}, cookie);
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie') ?? '', /^df_console_session_4408=; Max-Age=0/);
  // The id is gone with the session: the old cookie is the reader now.
  const stale = (await (await meta(cookie)).json()) as { actor: unknown; signedIn: boolean };
  assert.deepEqual([stale.actor, stale.signedIn], [{ name: 'This Mac', role: 'reader' }, false]);
  // A stale cookie never blocks a new sign-in.
  assert.equal(
    (
      await send(
        '/v1/session/password',
        { email: 'asha@example.test', password: USERS['asha@example.test'] },
        cookie,
      )
    ).status,
    200,
  );

  // Signed out is the same as never signed in: 401, not the reader.
  assert.equal((await toBridge('/api/signin/out', { token: asha })).status, 200);
  assert.equal(await refused({ 'x-df-session': asha }), 401);
  assert.equal((await get('/v1/demo/read', asha)).status, 401);

  // The bridge stops: a request with a token gets 503, and a request with none still reads.
  await bridge.stop();
  assert.equal(await refused({ 'x-df-session': mei }), 503);
  assert.equal((await get('/v1/demo/read', mei)).status, 503);
  assert.equal((await get('/v1/demo/read')).status, 200);
  assert.equal(demo.ran(), 3);
});

test('MOCK has no sign-in: the sample people stand in for it', async () => {
  const demo = demoModule();
  const host = '127.0.0.1:4408';
  const { app } = createApp({
    mode: 'MOCK',
    auth: authFor({ mode: 'MOCK' }),
    modules: [demo.module],
    hosts: [host],
    origins: [],
    store: tempStore('MOCK', [demo.module]),
    label: 'TEST',
  });
  const r = await app.request(`http://${host}/v1/session/password`, {
    method: 'POST',
    headers: { host, 'x-df-console': 'page', 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(r.status, 409);
});

test('sign-out that the bridge does not confirm: signed out here, and the page is told (503)', async () => {
  const said: string[] = [];
  const answers: Record<string, () => Response> = {
    '/api/signin/password': () =>
      Response.json({ token: 'bridge-token-1', name: 'Mei Tan', role: 'manager' }),
    '/api/signin/me': () => Response.json({ name: 'Mei Tan', role: 'manager', email: null }),
    '/api/signin/out': () => Response.json({ error: 'The people file cannot be read.' }, { status: 503 }),
  };
  const ask = (async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    said.push(path);
    return answers[path]();
  }) as typeof fetch;
  const demo = demoModule();
  const host = '127.0.0.1:4408';
  const { app } = createApp({
    mode: 'LIVE',
    auth: bridgeSession({ bridgeUrl: 'http://127.0.0.1:4401', fetch: ask }),
    modules: [demo.module],
    hosts: [host],
    origins: [],
    store: tempStore('LIVE', [demo.module]),
    label: 'TEST',
  });
  const headers = { host, 'x-df-console': 'page', 'content-type': 'application/json' };
  const send = (path: string, cookie = '') =>
    app.request(`http://${host}${path}`, { method: 'POST', headers: { ...headers, cookie }, body: '{}' });
  const c = ((await send('/v1/session/password')).headers.get('set-cookie') ?? '').split(';')[0];
  const out = await send('/v1/session/out', c);
  assert.equal(out.status, 503);
  assert.match(
    ((await out.json()) as { error: string }).error,
    /did not confirm the end of the session; it ends within 8 hours/,
  );
  assert.match(out.headers.get('set-cookie') ?? '', /^df_console_session_4408=; Max-Age=0/);
  assert.deepEqual(said, ['/api/signin/password', '/api/signin/out']);
  // Signed out here: the old cookie is the reader, and the bridge is not asked about it.
  const meta = (await (
    await app.request(`http://${host}/v1/meta`, { headers: { host, cookie: c } })
  ).json()) as {
    actor: unknown;
  };
  assert.deepEqual(meta.actor, { name: 'This Mac', role: 'reader' });
  assert.equal(said.length, 2);
});
