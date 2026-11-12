import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore, list, facets, TYPES } from './store.ts';
import { createApi } from './api.ts';
test('fixed estate, stable pages, bounded queries, isolated modes',() => {
  const db = openStore();
  try {
    assert.equal(list(db,new URLSearchParams('type=S3')).total,10000);
    assert.equal(list(db,new URLSearchParams()).total,10600);
    assert.equal(list(db,new URLSearchParams('account=Account+01&type=S3')).total,1000);
    const first = list(db,new URLSearchParams('pageSize=25'));
    const second = list(db,new URLSearchParams('page=2&pageSize=25'));
    assert.equal(first.data.length,25);
    assert.equal(new Set([...first.data,...second.data].map(r => r.id)).size,50);
    assert.equal(list(db,new URLSearchParams('mode=LIVE')).total,0);
    for (const q of ['page=0','pageSize=101','page=NaN','sort=name;DROP TABLE resources','order=oops','mode=oops']) assert.throws(() => list(db,new URLSearchParams(q)));
    assert.equal(list(db,new URLSearchParams('search=%27+OR+1%3D1')).total,0);
  } finally {db.close();}
});
test('HTTP refuses live, invalid queries and foreign host/origin',async () => {
  const db = openStore(), app = createApi(db);
  try {
    for (const [url,status] of [['http://localhost/estate/resources',200],['http://localhost/estate/resources?mode=LIVE',403],['http://localhost/estate/resources?pageSize=1000',400],['http://evil.test/estate/resources',403]] as const) assert.equal((await app.request(url)).status,status);
    assert.equal((await app.request('http://localhost/estate/resources',{headers:{Origin:'http://evil.test'}})).status,403);
  } finally {db.close();}
});
test('facets follow the data; LIVE rows never leak into MOCK',async () => {
  const db = openStore(), app = createApi(db);
  try {
    const f = facets(db,'MOCK');
    assert.equal(f.total,10600);
    assert.deepEqual(f.facets.type,Object.keys(TYPES).sort());
    assert.equal(f.facets.account.length,10);
    db.prepare("INSERT INTO resources VALUES ('live-1','LIVE','Account 99','S3','live-1','Needs fix',1)").run();
    assert.equal(list(db,new URLSearchParams()).total,10600);
    assert.ok(!facets(db,'MOCK').facets.account.includes('Account 99'));
    assert.equal(list(db,new URLSearchParams('mode=LIVE')).total,1);
    assert.equal((await app.request('http://localhost/estate/facets')).status,200);
    assert.equal((await app.request('http://localhost/estate/facets?mode=LIVE')).status,403);
    assert.equal((await app.request('http://localhost/estate/facets?mode=oops')).status,400);
  } finally {db.close();}
});
