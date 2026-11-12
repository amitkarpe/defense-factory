// The console API contract (Goal 40 prototype A). The same cases as prototype B, on the Goal 39 Estate server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from './store.ts';
import { createApi } from './api.ts';

const PAGE = 'http://127.0.0.1:4460';
function server() {
  const db = openStore(), app = createApi(db, PAGE);
  const call = async (person: string, path: string, init: RequestInit = {}) => {
    const res = await app.request('http://127.0.0.1:4461/api' + path, { ...init, headers: { 'Content-Type': 'application/json', 'x-df-person': person, ...init.headers } });
    return { status: res.status, body: await res.json() as any };
  };
  return { db, app, call, post: (person: string, path: string, body: unknown) => call(person, path, { method: 'POST', body: JSON.stringify(body) }) };
}

test('the sample estate loads; the server pages, sorts and filters', async () => {
  const { call } = server();
  assert.equal((await call('Vera Ong', '/findings?limit=1')).body.total, 12_000);
  assert.equal((await call('Vera Ong', '/findings?status=requested&limit=1')).body.total, 17);
  const a = await call('Asha Rao', '/findings?severity=critical&status=open&sort=due&order=asc&offset=100&limit=50');
  const b = await call('Asha Rao', '/findings?severity=critical&status=open&sort=due&order=asc&offset=100&limit=50');
  assert.deepEqual(a.body.data.map((r: any) => r.id), b.body.data.map((r: any) => r.id));
  assert.ok(a.body.data.length === 50 && a.body.data.every((r: any) => r.severity === 'critical' && r.status === 'open'));
  const f = (await call('Asha Rao', '/findings/facets?module=cost')).body;
  assert.deepEqual(f.severity.map((x: any) => x.value).sort(), ['low', 'medium']);
  assert.equal(f.module.length, 4);
});

test('bad queries, unknown people and foreign origins are refused', async () => {
  const { app, call } = server();
  for (const bad of ['?sort=id;DROP', '?order=up', '?limit=0', '?limit=201', '?offset=-1', '?colour=red', '?due=soon']) assert.equal((await call('Asha Rao', '/findings' + bad)).status, 400, bad);
  for (const who of ['', 'Nobody', 'constructor']) assert.equal((await call(who, '/meta')).status, 401, who);
  const headers = { 'x-df-person': 'Asha Rao' };
  assert.equal((await app.request('http://127.0.0.1:4461/api/meta', { headers: { ...headers, Origin: 'http://evil.example' } })).status, 403);
  assert.equal((await app.request('http://10.0.0.5:4461/api/meta', { headers })).status, 403);
  assert.equal((await app.request('http://127.0.0.1:4461/api/meta', { headers: { ...headers, Origin: PAGE } })).status, 200);
});

test('only an ops engineer can request; only another manager can decide; the timeline shows it', async () => {
  const { call, post } = server();
  const open = (await call('Asha Rao', '/findings?status=open&limit=3')).body.data.map((r: any) => ({ id: r.id, revision: r.revision }));
  assert.equal((await post('Vera Ong', '/requests', { reason: 'please', ids: open })).status, 403);
  assert.equal((await post('Mei Lin', '/requests', { reason: 'please', ids: open })).status, 403);
  assert.equal((await post('Asha Rao', '/requests', { reason: '', ids: open })).status, 400);
  const made = await post('Asha Rao', '/requests', { reason: 'Fix before the audit', ids: open });
  assert.deepEqual([made.status, made.body.count], [201, 3]);
  assert.equal((await post('Ben Tan', '/requests', { reason: 'Me too', ids: open })).status, 409);
  const id = made.body.id;
  assert.equal((await post('Ben Tan', `/requests/${id}/approve`, {})).status, 403);
  assert.equal((await post('Vera Ong', `/requests/${id}/approve`, {})).status, 403);
  const done = await post('Mei Lin', `/requests/${id}/approve`, {});
  assert.deepEqual([done.status, done.body.state, done.body.fixed], [200, 'done', 3]);
  assert.equal((await post('Dev Kumar', `/requests/${id}/approve`, {})).status, 409);
  const after = (await call('Vera Ong', `/findings/${open[0].id}`)).body;
  assert.deepEqual([after.finding.status, after.finding.revision], ['fixed', open[0].revision + 1]);
  assert.deepEqual(after.timeline.map((e: any) => e.action), ['found', 'requested', 'approved', 'fixed', 're-checked']);
});

test('the requester cannot approve; reject gives findings back; a changed finding retires the request', async () => {
  const { db, call, post } = server();
  db.prepare("UPDATE requests SET requester = 'Mei Lin' WHERE id = 'REQ-0001'").run(); // one person with both hats
  const own = await post('Mei Lin', '/requests/REQ-0001/approve', {});
  assert.equal(own.status, 403); assert.match(own.body.error, /Another person/);
  assert.equal((await post('Dev Kumar', '/requests/REQ-0003/reject', { reason: 'Wait for the owner' })).body.state, 'rejected');
  assert.equal((await call('Vera Ong', '/findings?status=requested&limit=1')).body.total, 16);
  const item = db.prepare("SELECT finding_id AS id FROM request_items WHERE request_id = 'REQ-0002' LIMIT 1").get()!;
  db.prepare('UPDATE findings SET revision = revision + 1 WHERE id = ?').run(item.id as string);
  const stale = await post('Mei Lin', '/requests/REQ-0002/approve', {});
  assert.deepEqual([stale.body.state, stale.body.fixed], ['stale', 0]);
});

test('"all that match" is expanded by the server, and capped at 500', async () => {
  const { post } = server();
  const tooMany = await post('Ben Tan', '/requests', { reason: 'Everything', filter: { severity: 'low' } });
  assert.equal(tooMany.status, 400); assert.match(tooMany.body.error, /up to 500/);
  const some = await post('Ben Tan', '/requests', { reason: 'Cost findings in the sandbox', filter: { module: 'cost', account: 'sandbox-dev' } });
  assert.equal(some.status, 201); assert.ok(some.body.count > 0 && some.body.count <= 500);
});

test('saved views and the overview', async () => {
  const { call, post } = server();
  assert.equal((await call('Asha Rao', '/views')).body.total, 4);
  assert.equal((await post('Vera Ong', '/views', { name: 'Mine', state: 'severity=low' })).status, 403);
  const mine = await post('Asha Rao', '/views', { name: 'Sandbox cost', state: 'module=cost&account=sandbox-dev' });
  assert.equal(mine.status, 201);
  assert.equal((await call('Ben Tan', `/views/${mine.body.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await call('Asha Rao', `/views/${mine.body.id}`, { method: 'DELETE' })).status, 200);
  const o = (await call('Mei Lin', '/overview')).body;
  assert.equal(o.tiles.open.value, 6_889);
  assert.equal(o.byModule.reduce((sum: number, r: any) => sum + r.n, 0), 6_889);
  assert.deepEqual([o.trend.length, o.topAccounts.length, o.resources, o.accounts], [30, 5, 4000, 10]);
});
