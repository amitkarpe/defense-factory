import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.ts';
import {approvalSchema,propose,approve} from './approval.ts';
import {createApi} from './api.ts';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
test('frozen selection, roles, separate approver, replay refusal and readback ledger',()=>{
  const db=openStore();approvalSchema(db);
  const requester={name:'Sample requester',role:'ops' as const}, approver={name:'Sample approver',role:'manager' as const};
  const items=[{id:'mock-1-s3-0002',revision:1},{id:'mock-1-s3-0005',revision:1}];
  try {
    assert.throws(()=>propose(db,approver,items));
    assert.throws(()=>propose(db,requester,[...items,items[0]]));
    const plan=propose(db,requester,items);
    assert.throws(()=>approve(db,requester,plan.id));
    assert.throws(()=>approve(db,{...approver,name:requester.name},plan.id));
    const stale=propose(db,requester,items);
    const done=approve(db,approver,plan.id);
    assert.equal(done.result.length,2);assert.equal(done.result[0]?.finding,'Compliant');
    assert.throws(()=>approve(db,approver,plan.id));
    assert.equal(approve(db,approver,stale.id).state,'stale');
    assert.equal(db.prepare('SELECT state FROM plans WHERE id=?').get(stale.id)!.state,'stale');
    assert.throws(()=>approve(db,approver,stale.id));
    assert.equal(db.prepare("SELECT count(*) n FROM events WHERE action='rechecked'").get()!.n,1);
  }finally{db.close();}
});
test('HTTP keeps old pending plans reachable and records the resolved actor on refusals',async()=>{
  const db=openStore(),app=createApi(db);
  const requester={name:'Sample requester',role:'ops' as const};
  try{
    const oldest=propose(db,requester,[{id:'mock-1-s3-0002',revision:1}]);
    for(let i=0;i<25;i++)propose(db,requester,[{id:'mock-1-s3-0002',revision:1}]);
    const listing=await(await app.request('http://localhost/estate/plans')).json() as {data:{id:string}[]};
    assert.equal(listing.data.length,26);assert.ok(listing.data.some(p=>p.id===oldest.id));
    for(const person of ['requester','approver','']){
      const result=await app.request('http://localhost/estate/plans/missing/approve',{method:'POST',headers:{'Content-Type':'application/json',...(person?{'x-estate-person':person}:{})},body:'{}'});
      assert.equal(result.status,403);
    }
    assert.deepEqual(db.prepare("SELECT actor FROM events WHERE action='approval-refused' ORDER BY seq").all().map(r=>r.actor),['Sample requester','Sample approver','unverified']);
  }finally{db.close();}
});
test('signed identity calls use each selected lab bridge, without opening a port',()=>{
  const config=JSON.parse(readFileSync(new URL('../lab/labs.json',import.meta.url),'utf8')) as {labs:Record<string,{bridge:number}>};
  for(const [name,lab] of Object.entries(config.labs)){
    const result=spawnSync(process.execPath,['--input-type=module','-e',"globalThis.fetch=async url=>{process.stdout.write(String(url));return Response.json({name:'Sample requester',role:'ops'});};const {bridgeActor}=await import('./approval.ts');await bridgeActor('test-session');"],{cwd:import.meta.dirname,env:{...process.env,DF_LAB_NAME:name,DF_BRIDGE_PORT:undefined},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);assert.equal(new URL(result.stdout).port,String(lab.bridge));
  }
});
test('each selected lab accepts its localhost and IP page origins but refuses other ports',()=>{
  const config=JSON.parse(readFileSync(new URL('../lab/labs.json',import.meta.url),'utf8')) as {labs:Record<string,{page:number}>};
  for(const [name,lab] of Object.entries(config.labs)){
    const script="const {openStore}=await import('./store.ts');const {createApi}=await import('./api.ts');const db=openStore();const app=createApi(db);const port=Number(process.env.TEST_ESTATE_PAGE);const statuses=[];for(const origin of ['http://127.0.0.1:'+port,'http://localhost:'+port,'http://localhost:'+(port+99)])statuses.push((await app.request('http://localhost/estate/resources',{headers:{Origin:origin}})).status);console.log(JSON.stringify(statuses));db.close();";
    const result=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:import.meta.dirname,env:{...process.env,DF_LAB_NAME:name,DF_PAGE_PORT:undefined,TEST_ESTATE_PAGE:String(lab.page)},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);assert.deepEqual(JSON.parse(result.stdout),[200,200,403]);
  }
});
