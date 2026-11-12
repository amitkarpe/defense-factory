// The contract of the foundation server. Each case is a rule that must hold for every later module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootMock } from './boot.ts';
import { createApp } from './kernel/http.ts';
import { samplePeople } from './kernel/auth.ts';
import { MODULES } from './modules/index.ts';
import { PEOPLE } from '../docs/foundation/proto-kit/mockdata.ts';
import {mkdtempSync,mkdirSync,realpathSync,symlinkSync,writeFileSync,statSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {privateDbPath} from './kernel/paths.ts';

const PAGE = 'http://127.0.0.1:4470';
function server() {
  const db = bootMock();
  const app = createApp({ stores: { MOCK: db }, auth: samplePeople(PEOPLE), origins: [PAGE], modules: MODULES });
  const call = async (person: string, path: string, init: RequestInit = {}) => {
    const res = await app.request('http://127.0.0.1:4471/api' + path, { ...init, headers: { 'Content-Type': 'application/json', 'x-df-person': person, ...init.headers } });
    return { status: res.status, body: await res.json() as any };
  };
  const post = (person: string, path: string, body: unknown) => call(person, path, { method: 'POST', body: JSON.stringify(body) });
  return { db, call, post };
}

test('the sample estate loads: 12,000 findings, 17 of them requested', async () => {
  const { call } = server();
  const all = await call('Vera Ong', '/findings?limit=1');
  assert.equal(all.body.total, 12_000);
  assert.equal((await call('Vera Ong', '/findings?status=requested&limit=1')).body.total, 17);
  assert.equal((await call('Vera Ong', '/findings?status=open,requested&limit=1')).body.total, 6_889);
});

test('the server pages, sorts and filters; a second call gives the same order', async () => {
  const { call } = server();
  const a = await call('Asha Rao', '/findings?severity=critical&status=open&sort=due&order=asc&offset=100&limit=50');
  const b = await call('Asha Rao', '/findings?severity=critical&status=open&sort=due&order=asc&offset=100&limit=50');
  assert.equal(a.body.data.length, 50);
  assert.deepEqual(a.body.data.map((r: any) => r.id), b.body.data.map((r: any) => r.id));
  assert.ok(a.body.data.every((r: any) => r.severity === 'critical' && r.status === 'open'));
  assert.ok(a.body.data[0].due_at <= a.body.data[49].due_at);
});

test('facets count with the other filters applied', async () => {
  const { call } = server();
  const f = (await call('Asha Rao', '/findings/facets?module=cost')).body;
  assert.deepEqual(f.severity.map((x: any) => x.value).sort(), ['low', 'medium']); // cost rules are low or medium
  assert.equal(f.module.length, 4); // its own filter is not applied to itself
});

test('a bad query is refused, never passed to SQL', async () => {
  const { call } = server();
  for (const bad of ['?sort=id;DROP','?sort=constructor','?toString=oops', '?order=up', '?limit=0', '?limit=201', '?offset=-1', '?colour=red', '?due=soon'])
    assert.equal((await call('Asha Rao', '/findings' + bad)).status, 400, bad);
});

test('no person, an unknown person, an odd name: refused', async () => {
  const { call } = server();
  for (const who of ['', 'Nobody', 'constructor', 'toString']) assert.equal((await call(who, '/meta')).status, 401, who);
});

test('a foreign origin, a foreign host and LIVE mode are refused', async () => {
  const db = bootMock();
  const app = createApp({ stores: { MOCK: db }, auth: samplePeople(PEOPLE), origins: [PAGE], modules: MODULES });
  const headers = { 'x-df-person': 'Asha Rao' };
  assert.equal((await app.request('http://127.0.0.1:4471/api/meta', { headers: { ...headers, Origin: 'http://evil.example' } })).status, 403);
  assert.equal((await app.request('http://10.0.0.5:4471/api/meta', { headers })).status, 403);
  assert.equal((await app.request('http://127.0.0.1:4471/api/meta', { headers: { ...headers, 'x-df-mode': 'LIVE' } })).status, 403);
  assert.equal((await app.request('http://127.0.0.1:4471/api/meta', { headers: { ...headers, Origin: PAGE } })).status, 200);
});

test('only an ops engineer can request; only another manager can decide', async () => {
  const { call, post } = server();
  const open = (await call('Asha Rao', '/findings?status=open&limit=3')).body.data.map((r: any) => ({ id: r.id, revision: r.revision }));
  assert.equal((await post('Vera Ong', '/requests', { reason: 'please', ids: open })).status, 403);
  assert.equal((await post('Mei Lin', '/requests', { reason: 'please', ids: open })).status, 403);
  assert.equal((await post('Asha Rao', '/requests', { reason: '', ids: open })).status, 400);
  const made = await post('Asha Rao', '/requests', { reason: 'Fix before the audit', ids: open });
  assert.equal(made.status, 201);
  assert.equal(made.body.count, 3);
  // The same findings cannot be requested twice.
  assert.equal((await post('Ben Tan', '/requests', { reason: 'Me too', ids: open })).status, 409);
  const id = made.body.id;
  assert.equal((await post('Ben Tan', `/requests/${id}/approve`, {})).status, 403);   // ops cannot approve
  assert.equal((await post('Vera Ong', `/requests/${id}/approve`, {})).status, 403);  // a viewer cannot approve
  const done = await post('Mei Lin', `/requests/${id}/approve`, {});
  assert.deepEqual([done.status, done.body.state, done.body.fixed], [200, 'done', 3]);
  assert.equal((await post('Dev Kumar', `/requests/${id}/approve`, {})).status, 409); // not twice
  const after = (await call('Vera Ong', `/findings/${open[0].id}`)).body;
  assert.equal(after.finding.status, 'fixed');
  assert.equal(after.finding.revision, open[0].revision + 1);
  assert.deepEqual(after.timeline.map((e: any) => e.action), ['found', 'requested', 'approved', 'fixed', 're-checked']);
});

test('a manager who also has the requester name cannot approve their own request', async () => {
  const db = bootMock();
  // One person with both hats, to prove the two-person rule is its own check.
  const app = createApp({ stores: { MOCK: db }, auth: { actor: h => h('x-df-person') === 'ops' ? { name: 'Sam', role: 'ops' } : { name: 'Sam', role: 'manager' } }, origins: [PAGE], modules: MODULES });
  const call = (hat: string, path: string, body?: unknown) => app.request('http://127.0.0.1:4471/api' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'x-df-person': hat }, body: body ? JSON.stringify(body) : undefined });
  const open = ((await (await call('ops', '/findings?status=open&limit=1')).json()) as any).data.map((r: any) => ({ id: r.id, revision: r.revision }));
  const made = (await (await call('ops', '/requests', { reason: 'Mine', ids: open })).json()) as any;
  const res = await call('manager', `/requests/${made.id}/approve`, {});
  assert.equal(res.status, 403);
  assert.match(((await res.json()) as any).error, /Another person/);
});

test('reject gives the findings back; a changed finding retires the request with nothing applied', async () => {
  const { db, call, post } = server();
  const rejected = await post('Dev Kumar', '/requests/REQ-0003/reject', { reason: 'Wait for the owner' });
  assert.equal(rejected.body.state, 'rejected');
  assert.equal((await call('Vera Ong', '/findings?status=requested&limit=1')).body.total, 16);
  // Someone else changes one finding of REQ-0002 after the request was made.
  const item = db.prepare("SELECT finding_id AS id FROM request_items WHERE request_id = 'REQ-0002' LIMIT 1").get() as { id: string };
  db.prepare('UPDATE findings SET revision = revision + 1 WHERE id = ?').run(item.id);
  const stale = await post('Mei Lin', '/requests/REQ-0002/approve', {});
  assert.deepEqual([stale.body.state, stale.body.fixed], ['stale', 0]);
  assert.equal((await call('Vera Ong', '/findings?status=requested&limit=1')).body.total, 12); // only REQ-0001 still waits
});

test('"all that match" is expanded by the server, and capped', async () => {
  const { post } = server();
  const tooMany = await post('Ben Tan', '/requests', { reason: 'Everything', filter: { severity: 'low' } });
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.body.error, /up to 500/);
  const some = await post('Ben Tan', '/requests', { reason: 'All idle servers in the sandbox', filter: { status:'open',rule: 'ec2-idle', account: 'sandbox-dev' } });
  assert.equal(some.status, 201);
  assert.ok(some.body.count > 0 && some.body.count <= 500);
});

test('the audit trail cannot be changed or deleted', () => {
  const { db } = server();
  assert.throws(() => db.exec("UPDATE events SET actor = 'x'"), /append-only/);
  assert.throws(() => db.exec('DELETE FROM events'), /append-only/);
});

test('saved views: four built in; a person saves and deletes only their own; a viewer cannot save', async () => {
  const { call, post } = server();
  assert.equal((await call('Asha Rao', '/views')).body.total, 4);
  assert.equal((await post('Vera Ong', '/views', { name: 'Mine', state: 'severity=low' })).status, 403);
  const mine = await post('Asha Rao', '/views', { name: 'Sandbox idle', state: 'rule=ec2-idle&account=sandbox-dev' });
  assert.equal(mine.status, 201);
  assert.equal((await call('Asha Rao', '/views')).body.total, 5);
  assert.equal((await call('Ben Tan', '/views')).body.total, 4);
  assert.equal((await call('Ben Tan', `/views/${mine.body.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await call('Asha Rao', '/views/all-open', { method: 'DELETE' })).status, 404);
  assert.equal((await call('Asha Rao', `/views/${mine.body.id}`, { method: 'DELETE' })).status, 200);
});

test('the overview adds up', async () => {
  const { call } = server();
  const o = (await call('Mei Lin', '/overview')).body;
  assert.equal(o.tiles.open.value, 6_889);
  assert.equal(o.trend.length, 30);
  assert.equal(o.byModule.reduce((sum: number, r: any) => sum + r.n, 0), 6_889);
  assert.equal(o.topAccounts.length, 5);
});

test('overview fixed-seven tile and request links use matching server filters; due facets have counts',async()=>{
  const {call}=server();const o=(await call('Mei Lin','/overview')).body;
  assert.equal((await call('Mei Lin','/findings?fixed=7d&limit=1')).body.total,o.tiles.fixed7.value);
  assert.equal((await call('Mei Lin','/findings?request=REQ-0002&limit=1')).body.total,4);
  const f=(await call('Mei Lin','/findings/facets')).body;
  assert.equal(f.due.find((r:any)=>r.value==='overdue').count,o.tiles.overdue.value);
  assert.equal(f.due.find((r:any)=>r.value==='7d').count,o.tiles.due7.value);
});
test('select all expands the actual filter; it cannot substitute unselected open findings',async()=>{
  const {post}=server();
  const res=await post('Asha Rao','/requests',{reason:'Review the waiting rows',filter:{request:'REQ-0002',status:'requested'}});
  assert.equal(res.status,409);assert.match(res.body.error,/not open/);
});
test('cache aliases, existing/dangling file links and sidecars cannot write into Git; folder is 0700',()=>{
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'proto-c-path-')));
  try{
    const repo=join(dir,'repo'),outside=join(dir,'out');mkdirSync(repo);mkdirSync(outside,{mode:0o755});
    symlinkSync(repo,join(dir,'alias'));
    const inside=join(repo,'cache.sqlite');symlinkSync(inside,join(outside,'dangling.sqlite'));
    assert.throws(()=>privateDbPath(join(dir,'alias','cache.sqlite'),repo),/outside/);
    assert.throws(()=>privateDbPath(join(outside,'dangling.sqlite'),repo),/outside/);
    writeFileSync(inside,'test');assert.throws(()=>privateDbPath(join(outside,'dangling.sqlite'),repo),/outside/);
    const normal=join(outside,'normal.sqlite');assert.equal(privateDbPath(normal,repo),normal);
    assert.equal(statSync(outside).mode&0o777,0o700);
    symlinkSync(inside,normal+'-wal');assert.throws(()=>privateDbPath(normal,repo),/sidecars/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
