// The authority boundary (docs/foundation/M1.md, section 3.4). Each case must be refused.
// Slice 2a has the tests that need no database: A2, A3, A4, A5, A7, A8 and A11 (requests).
// A1, A6, A9 and A12 need commands or a database, and come with slice 2b.
import { serve } from '@hono/node-server';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { demoModule } from '../test/demo.ts';
import { authFor, can, policyOf, ROLES, type AuthPort, type Role } from './auth.ts';
import { createApp, MAX_BODY } from './http.ts';
import type { Mode } from './mode.ts';

const HOST = '127.0.0.1:4408';
const ORIGIN = 'http://127.0.0.1:4407';

interface Call {
  url: string;
  headers: Record<string, string>;
  method?: string;
  body?: string;
}
/** A stand-in for the bridge: it records each call and answers with what the test gives. */
function fakeBridge(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const ask = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: String(url), headers, method: init?.method, body: init?.body as string });
    return answer();
  }) as typeof fetch;
  return { ask, calls };
}
const person = (name: string, role: string) => () => Response.json({ name, role, email: null });

function server(mode: Mode, ask?: typeof fetch, auth?: AuthPort) {
  const demo = demoModule();
  const config = mode === 'MOCK' ? { mode } : { mode, bridgeUrl: 'http://127.0.0.1:4401' };
  const built = createApp({
    mode,
    auth: auth ?? authFor(config, ask),
    modules: [demo.module],
    hosts: [HOST, 'localhost:4408'],
    origins: [ORIGIN, 'http://localhost:4407'],
  });
  const call = async (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
    built.app.request(`http://${HOST}${path}`, { ...init, headers: { host: HOST, ...headers } });
  return { ...built, call, ran: demo.ran };
}
const post = (body = '{}'): RequestInit => ({ method: 'POST', body });
const PAGE = { 'x-df-console': 'page', 'content-type': 'application/json' };
const error = async (r: Response): Promise<string> => ((await r.json()) as { error: string }).error;

test('meta says the mode, the actor and the one policy table', async () => {
  const s = server('MOCK');
  const meta = (await (await s.call('/v1/meta')).json()) as Record<string, unknown>;
  assert.deepEqual(meta.actor, { name: 'This Mac', role: 'reader' });
  assert.equal(meta.mode, 'MOCK');
  assert.deepEqual(Object.keys(meta.policy as object).sort(), [
    'demo.export',
    'demo.manage',
    'demo.read',
    'demo.work',
  ]);
  assert.deepEqual(meta.modules, ['demo']);
});

test('A2: LIVE ignores x-df-person. With no session token the actor is the reader', async () => {
  const bridge = fakeBridge(person('Mei Tan', 'manager'));
  const s = server('LIVE', bridge.ask);
  const meta = (await (await s.call('/v1/meta', { 'x-df-person': 'Mei Lin' })).json()) as { actor: unknown };
  assert.deepEqual(meta.actor, { name: 'This Mac', role: 'reader' });
  assert.equal((await s.call('/v1/demo/manage', { 'x-df-person': 'Mei Lin' })).status, 403);
  assert.equal((await s.call('/v1/demo/read', { 'x-df-person': 'Mei Lin' })).status, 200);
  assert.equal(bridge.calls.length, 0, 'no token, so no question to the bridge');
});

test('LIVE with a session token: the bridge names the person, and the page cannot', async () => {
  const bridge = fakeBridge(person('Mei Tan', 'manager'));
  const s = server('LIVE', bridge.ask);
  const r = await s.call('/v1/meta', { 'x-df-session': 'token-1', 'x-df-person': 'Ben Tan' });
  assert.deepEqual(((await r.json()) as { actor: unknown }).actor, { name: 'Mei Tan', role: 'manager' });
  assert.equal(bridge.calls.length, 1);
  const call = bridge.calls[0];
  assert.equal(call.url, 'http://127.0.0.1:4401/api/signin/me');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers['x-df-session'], 'token-1');
  assert.equal(call.headers['x-defense-factory'], 'page');
  assert.equal(call.headers['content-type'], 'application/json');
  assert.equal(call.headers['x-df-person'], undefined, 'the picked name is never sent on');
  assert.equal((await s.call('/v1/demo/manage', { 'x-df-session': 'token-1' })).status, 200);
});

test('A3: LIVE with a token that the bridge does not know is 401, never the reader', async () => {
  const bridge = fakeBridge(() => Response.json({ error: 'Not signed in.' }, { status: 401 }));
  const s = server('LIVE', bridge.ask);
  for (const path of ['/v1/meta', '/v1/demo/read', '/v1/demo/manage']) {
    assert.equal((await s.call(path, { 'x-df-session': 'old-token' })).status, 401, path);
  }
  // A token that is too long to be one is refused without a question.
  const before = bridge.calls.length;
  assert.equal((await s.call('/v1/demo/read', { 'x-df-session': 'x'.repeat(101) })).status, 401);
  assert.equal(bridge.calls.length, before);
  assert.equal(s.ran(), 0);
});

test('A4: LIVE with a token and no usable answer from the bridge is 503, never the reader', async () => {
  const answers: Record<string, () => Response | Promise<Response>> = {
    'the bridge is down': () => Promise.reject(new Error('connect ECONNREFUSED')),
    'the bridge has an error': () => Response.json({ error: 'x' }, { status: 500 }),
    'no people list (400)': () => Response.json({ error: 'x' }, { status: 400 }),
    'not JSON': () => new Response('<html>', { status: 200 }),
    'JSON null': () => Response.json(null),
    'no name': () => Response.json({ role: 'ops' }),
    'an unknown role': () => Response.json({ name: 'Eve', role: 'admin' }),
    'the reader role from outside': () => Response.json({ name: 'Eve', role: 'reader' }),
  };
  for (const [what, answer] of Object.entries(answers)) {
    const s = server('LIVE', fakeBridge(answer).ask);
    const r = await s.call('/v1/demo/read', { 'x-df-session': 'token-1' });
    assert.equal(r.status, 503, what);
    assert.match(await error(r), /^Cannot check who you are/, what);
    assert.equal(s.ran(), 0, what);
  }
});

test('A5: a MOCK server never calls a bridge, whatever the request says', async () => {
  const bridge = fakeBridge(person('Mei Tan', 'manager'));
  const s = server('MOCK', bridge.ask);
  const tries: Record<string, string>[] = [
    {},
    { 'x-df-session': 'token-1' },
    { 'x-df-session': 'token-1', 'x-df-person': 'Mei Lin' },
    { 'x-df-person': 'Mei Lin' },
  ];
  for (const headers of tries) {
    await s.call('/v1/meta', headers);
    await s.call('/v1/demo/manage?mode=LIVE', headers);
  }
  assert.equal(bridge.calls.length, 0);
  // The session token means nothing here: the actor is the reader, or the named sample person.
  const meta = (await (await s.call('/v1/meta', { 'x-df-session': 'token-1' })).json()) as { actor: unknown };
  assert.deepEqual(meta.actor, { name: 'This Mac', role: 'reader' });
});

test('MOCK: a sample person is known by name; an unknown name is 401, also a name of every object', async () => {
  const s = server('MOCK');
  const who = async (name: string) => s.call('/v1/meta', { 'x-df-person': encodeURIComponent(name) });
  assert.deepEqual(((await (await who('Mei Lin')).json()) as { actor: unknown }).actor, {
    name: 'Mei Lin',
    role: 'manager',
  });
  for (const name of ['Nobody', 'constructor', 'toString', '__proto__', '%E0%A4%A']) {
    assert.equal((await s.call('/v1/meta', { 'x-df-person': name })).status, 401, name);
  }
});

test('A7: each action with each role, through plain HTTP: the matrix of the policy table', async () => {
  const s = server('MOCK');
  const as: Record<Role, Record<string, string>> = {
    reader: {},
    ops: { 'x-df-person': 'Ben Tan' },
    manager: { 'x-df-person': 'Mei Lin' },
  };
  let allowed = 0;
  let refused = 0;
  for (const route of s.routes) {
    if (route.action === null) continue;
    for (const role of ROLES) {
      const init = route.method === 'POST' ? post() : {};
      const headers = route.method === 'POST' ? { ...as[role], ...PAGE } : as[role];
      const before = s.ran();
      const r = await s.call(route.path, headers, init);
      const may = can(s.policy, role, route.action);
      assert.equal(r.status, may ? 200 : 403, `${role} ${route.method} ${route.path}`);
      assert.equal(s.ran() - before, may ? 1 : 0, `${role} ${route.path}: the handler ran only when allowed`);
      if (may) allowed += 1;
      else refused += 1;
    }
  }
  assert.deepEqual([allowed, refused], [7, 5], 'the test module has 4 actions and 3 roles');
});

test('A8: the HTTP guards refuse before who-acts and before any handler', async () => {
  let asked = 0;
  const auth: AuthPort = {
    actor: async () => {
      asked += 1;
      return { name: 'Ben Tan', role: 'ops' };
    },
  };
  const s = server('MOCK', undefined, auth);
  const tries: [string, number, Promise<Response>][] = [
    ['another Host', 403, s.call('/v1/demo/read', { host: 'evil.example:4408' })],
    ['the right name on another port', 403, s.call('/v1/demo/read', { host: '127.0.0.1:4400' })],
    ['no Host', 403, Promise.resolve(s.app.request(`http://${HOST}/v1/demo/read`))],
    ['another Origin', 403, s.call('/v1/demo/read', { origin: 'http://evil.example' })],
    ['the old page as Origin', 403, s.call('/v1/demo/read', { origin: 'http://127.0.0.1:4400' })],
    ['Origin null', 403, s.call('/v1/demo/read', { origin: 'null' })],
    [
      'a POST without the page header',
      403,
      s.call('/v1/demo/export', { 'content-type': PAGE['content-type'] }, post()),
    ],
    [
      'a form POST',
      415,
      s.call(
        '/v1/demo/export',
        { ...PAGE, 'content-type': 'application/x-www-form-urlencoded' },
        post('a=1'),
      ),
    ],
    [
      'a POST with no content type',
      415,
      s.call('/v1/demo/export', { 'x-df-console': 'page' }, { method: 'POST' }),
    ],
    [
      'a body over 1 MB',
      413,
      s.call('/v1/demo/export', PAGE, post(JSON.stringify({ pad: 'x'.repeat(MAX_BODY) }))),
    ],
    [
      'a body that states a length over 1 MB',
      413,
      s.call('/v1/demo/export', { ...PAGE, 'content-length': String(MAX_BODY + 1) }, post()),
    ],
    ['PUT', 405, s.call('/v1/demo/read', PAGE, { method: 'PUT', body: '{}' })],
    ['DELETE', 405, s.call('/v1/demo/read', {}, { method: 'DELETE' })],
  ];
  for (const [what, status, answer] of tries) {
    const r = await answer;
    assert.equal(r.status, status, what);
    assert.equal(typeof (await error(r)), 'string', `${what}: the answer has the one error shape`);
  }
  assert.equal(asked, 0, 'who-acts was never asked');
  assert.equal(s.ran(), 0, 'no handler ran');
  // The same requests, allowed: the guards are not just refusing everything.
  assert.equal((await s.call('/v1/demo/read', { origin: ORIGIN })).status, 200);
  assert.equal((await s.call('/v1/demo/export', PAGE, post())).status, 200);
  assert.equal(
    (await s.call('/v1/demo/export', { ...PAGE, origin: ORIGIN }, post('{"ids":[1]}'))).status,
    200,
  );
});

test('a browser of the console page may ask first (preflight); another origin may not', async () => {
  const s = server('MOCK');
  const ask = (origin: string) =>
    s.call(
      '/v1/demo/export',
      { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-df-console' },
      { method: 'OPTIONS' },
    );
  const ok = await ask(ORIGIN);
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(ok.headers.get('access-control-allow-headers') ?? '', /x-df-console/);
  assert.equal((await ask('http://evil.example')).status, 403);
  assert.equal(s.ran(), 0);
});

test('A11 (requests): a mode that is unknown or is not this server’s mode is 400', async () => {
  const mock = server('MOCK');
  for (const query of ['mode=LIVE', 'mode=mock', 'mode=', 'mode=PROD', 'mode=MOCK&mode=LIVE']) {
    const r = await mock.call(`/v1/demo/read?${query}`);
    assert.equal(r.status, 400, query);
    assert.match(await error(r), /runs in MOCK mode/);
  }
  assert.equal((await mock.call('/v1/demo/read?mode=MOCK')).status, 200);
  const live = server('LIVE', fakeBridge(person('Mei Tan', 'manager')).ask);
  assert.equal((await live.call('/v1/demo/read?mode=MOCK')).status, 400);
  assert.equal((await live.call('/v1/demo/read?mode=LIVE')).status, 200);
});

test('the order of checks: guards, then mode, then who acts, then role', async () => {
  const bridge = fakeBridge(() => Response.json({}, { status: 401 }));
  const s = server('LIVE', bridge.ask);
  const bad = { 'x-df-session': 'old-token' };
  // Guard before mode.
  assert.equal((await s.call('/v1/demo/manage?mode=MOCK', { ...bad, host: 'evil.example' })).status, 403);
  // Mode before who acts: the bridge is not asked.
  assert.equal((await s.call('/v1/demo/manage?mode=MOCK', bad)).status, 400);
  assert.equal(bridge.calls.length, 0);
  // Who acts before role.
  assert.equal((await s.call('/v1/demo/manage', bad)).status, 401);
  // Role before the handler; an unknown path is 404 after all of them.
  assert.equal((await s.call('/v1/demo/manage')).status, 403);
  assert.equal((await s.call('/v1/demo/nothing')).status, 404);
  assert.equal(s.ran(), 0);
});

test('an odd form of a path never gets past a guard or the role check, on a real listener', async () => {
  // Hono fixed bugs of this kind in November 2026 (a wildcard guard that was skipped for some paths). This keeps them fixed here.
  const s = server('MOCK');
  const listener = serve({ fetch: s.app.fetch, hostname: '127.0.0.1', port: 0 });
  await once(listener, 'listening');
  const { port } = listener.address() as AddressInfo;
  /** The status of a request whose first line and Host are sent as written: no client tidies the path. */
  const ask = (target: string, host: string): Promise<number> =>
    new Promise((resolve, reject) => {
      const socket = connect({ host: '127.0.0.1', port });
      let text = '';
      socket.on('data', (chunk) => (text += String(chunk)));
      socket.on('error', reject);
      socket.on('close', () => resolve(Number(text.split(' ')[1] ?? 0)));
      socket.write(`GET ${target} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`);
    });
  const forms = (path: string): string[] => [
    path,
    `${path}/`,
    `${path}?`,
    `${path}?x=1`,
    `${path};x=1`,
    `${path}%0A`,
    `${path}%0D`,
    `${path}%0D%0A`,
    `${path}%E2%80%A8`,
    `${path}%00`,
    `/${path}`,
    path.replace('/demo/', '//demo/'),
    path.replace('/demo/', '/demo/./'),
    path.replace('/demo/', '/demo/x/../'),
    path.replace('/demo/', '/other/../demo/'),
    path.replaceAll('/', '\\'),
    path.replace('/demo/', '\\demo\\'),
    path.toUpperCase(),
    path.replace('/v1/', '/%76%31/'),
    path.replace(/(\w)$/, (last) => `%${last.charCodeAt(0).toString(16)}`),
    `http://${HOST}${path}`,
    `http://evil.example${path}`,
    `//evil.example${path}`,
  ];
  try {
    // The reader may not use the manager's route, in any form: never 200.
    for (const target of forms('/v1/demo/manage')) {
      const status = await ask(target, HOST);
      assert.ok([400, 403, 404].includes(status), `the reader got ${status} for ${JSON.stringify(target)}`);
    }
    // Another Host is refused by the first guard, in any form: 403 (or 400 from Node), never 404 or 200.
    for (const target of [...forms('/v1/demo/read'), ...forms('/v1/meta')]) {
      const status = await ask(target, 'evil.example');
      assert.ok([400, 403].includes(status), `another Host got ${status} for ${JSON.stringify(target)}`);
    }
    assert.equal(s.ran(), 0, 'no handler ran');
    // The plain forms still work: the test does not pass because everything is refused.
    assert.equal(await ask('/v1/demo/read', HOST), 200);
    assert.equal(await ask('/v1/demo/read?mode=MOCK', HOST), 200);
    assert.equal(s.ran(), 2);
  } finally {
    listener.close();
  }
});

test('a module that breaks the route rules stops the start', () => {
  const build = (id: string, path: string, action: string, twice = false) =>
    createApp({
      mode: 'MOCK',
      auth: authFor({ mode: 'MOCK' }),
      hosts: [HOST],
      origins: [ORIGIN],
      modules: [
        {
          id,
          actions: { [`${id}.read`]: ['reader'] },
          routes: (kit) => {
            kit.get(path, action, () => Response.json({}));
            if (twice) kit.get(path, action, () => Response.json({}));
          },
        },
      ],
    });
  assert.doesNotThrow(() => build('audit', '/v1/audit/entries', 'audit.read'));
  assert.throws(() => build('audit', '/api/ledger', 'audit.read'), /must start with \/v1\/audit\//);
  assert.throws(() => build('audit', '/v1/other/entries', 'audit.read'), /must start with/);
  assert.throws(() => build('audit', '/v1/audit/entries', 'audit.write'), /not in its actions/);
  assert.throws(() => build('audit', '/v1/audit/entries', 'toString'), /not in its actions/);
  assert.throws(() => build('audit', '/v1/audit/entries', 'audit.read', true), /declared twice/);
  for (const id of ['meta', 'Audit', 'a', 'audit/x', '../x']) {
    assert.throws(() => build(id, `/v1/${id}/x`, `${id}.read`), /cannot be a module id/, id);
  }
});

test('the policy table refuses a bad row, and an action that is not in it is never allowed', () => {
  assert.throws(
    () => policyOf([{ id: 'audit', actions: { 'views.save': ['ops'] } }]),
    /must start with "audit\."/,
  );
  assert.throws(
    () => policyOf([{ id: 'audit', actions: { 'audit.read': ['admin' as Role] } }]),
    /unknown role "admin"/,
  );
  const twice = { id: 'audit', actions: { 'audit.read': ['reader' as Role] } };
  assert.throws(() => policyOf([twice, twice]), /declared twice/);
  const policy = policyOf([{ id: 'audit', actions: { 'audit.read': ['reader'] } }]);
  assert.equal(can(policy, 'reader', 'audit.read'), true);
  assert.equal(can(policy, 'manager', 'audit.read'), false);
  for (const action of ['audit.export', 'toString', 'constructor', '__proto__']) {
    assert.equal(can(policy, 'manager', action), false, action);
  }
});
