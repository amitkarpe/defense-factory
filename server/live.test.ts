import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,chmodSync,mkdirSync,symlinkSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeToken,authorized,privatePath} from './private.ts';
import {openStore} from './store.ts';
import {createApi} from './api.ts';
import {liveSchema,findLiveRef,asApprover} from './live.ts';
import {sessionNow,sessionName} from '../bridge/identity.ts';
import {retirePlan} from './approval.ts';
import {spawnSync} from 'node:child_process';
import {basename} from 'node:path';
test('token file states and every live route fail closed without cloud access',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'df-live-gates-')),path=join(dir,'token');
  process.env.DF_ESTATE_TOKEN_FILE=path;
  const db=openStore(),app=createApi(db);
  try{
    const routes=[['GET','/resources?mode=LIVE'],['GET','/facets?mode=LIVE'],['POST','/live/unlock'],['POST','/live/refresh'],['GET','/live/plans'],['POST','/live/plans'],['POST','/live/plans/anything/approve']];
    for(const [method,route] of routes)assert.equal((await app.request('http://localhost/estate'+route,{method,headers:{'Content-Type':'application/json','x-estate-person':'approver'},...(method==='POST'?{body:'{}'}:{})})).status,403);
    assert.equal(authorized('Bearer missing'),false);
    for(const text of ['', '{}','x'.repeat(1025)]){writeFileSync(path,text,{mode:0o600});assert.equal(authorized('Bearer '+text),false);}
    rmSync(path);mkdirSync(path);assert.equal(authorized('Bearer missing'),false);rmSync(path,{recursive:true});
    makeToken();const value=readFileSync(path,'utf8').trim();assert.equal(statSync(path).mode&0o777,0o600);
    assert.equal(authorized('Bearer '+value),true);assert.equal(authorized('Bearer wrong'),false);
    chmodSync(path,0o644);assert.equal(authorized('Bearer '+value),false);chmodSync(path,0o600);
    symlinkSync(path,join(dir,'link'));process.env.DF_ESTATE_TOKEN_FILE=join(dir,'link');assert.equal(authorized('Bearer '+value),false);process.env.DF_ESTATE_TOKEN_FILE=path;
    assert.throws(()=>privatePath(join(import.meta.dirname,'should-not-exist.sqlite')));
    symlinkSync(join(dir,'missing'),join(dir,'dangling'));assert.throws(()=>privatePath(join(dir,'dangling')));
    assert.equal((await app.request('http://localhost/estate/live/plans',{method:'POST',headers:{Authorization:'Bearer '+value,'Content-Type':'application/json','x-estate-person':'approver'},body:'{}'})).status,403);
  }finally{db.close();delete process.env.DF_ESTATE_TOKEN_FILE;rmSync(dir,{recursive:true});}
});
test('legacy live cache migrates without losing IDs, and equal references have distinct type identities',()=>{
  const db=openStore();
  try{
    db.exec("CREATE TABLE live_refs(id TEXT PRIMARY KEY,type TEXT,ref TEXT UNIQUE,fingerprint TEXT,writable INTEGER); INSERT INTO live_refs VALUES ('bucket-row','S3','same-name','old-proof',1)");
    liveSchema(db);
    db.prepare('INSERT INTO live_refs VALUES (?,?,?,?,?)').run('role-row','IAM','same-name','',0);
    assert.equal(findLiveRef(db,'S3','same-name')!.id,'bucket-row');assert.equal(findLiveRef(db,'S3','same-name')!.fingerprint,'old-proof');
    assert.equal(findLiveRef(db,'IAM','same-name')!.id,'role-row');
    liveSchema(db);assert.equal(db.prepare('SELECT count(*) n FROM live_refs').get()!.n,2);
  }finally{db.close();}
});
test('approver context survives async work and leaves the reader context unchanged',async()=>{
  const before=sessionNow(),previous=process.env.DF_ESTATE_TEST;process.env.DF_ESTATE_TEST='1';
  try{
    const actor={name:'Sample approver',role:'manager' as const};
    const during=await asApprover(actor,async()=>{await Promise.resolve();return sessionNow();});
    assert.equal(during,sessionName(actor.name,true));assert.equal(sessionNow(),before);
  }finally{if(previous===undefined)delete process.env.DF_ESTATE_TEST;else process.env.DF_ESTATE_TEST=previous;}
});
test('retiring a live selection is terminal, mode-bound and cannot retire a consumed plan',()=>{
  const db=openStore();createApi(db);
  const actor={name:'Sample approver',role:'manager' as const};
  try{
    db.prepare('INSERT INTO plans VALUES (?,?,?,?,?,?,?)').run('stale-live','LIVE','Sample requester','pending','[]',null,null);
    assert.throws(()=>retirePlan(db,'MOCK',actor,'stale-live'));
    assert.equal(retirePlan(db,'LIVE',actor,'stale-live').state,'stale');
    assert.throws(()=>retirePlan(db,'LIVE',actor,'stale-live'));
    db.prepare("UPDATE plans SET state='running' WHERE id=?").run('stale-live');
    assert.throws(()=>retirePlan(db,'LIVE',actor,'stale-live'));
    assert.equal(db.prepare("SELECT actor FROM events WHERE action='stale-plan'").get()!.actor,actor.name);
  }finally{db.close();}
});
test('default live cache paths are distinct for every lab without touching another lab file',()=>{
  const config=JSON.parse(readFileSync(new URL('../lab/labs.json',import.meta.url),'utf8')) as {labs:Record<string,unknown>};
  const paths=[];
  for(const lab of Object.keys(config.labs)){
    const result=spawnSync(process.execPath,['--input-type=module','-e',"const {estateDatabasePath}=await import('./private.ts');process.stdout.write(estateDatabasePath());"],{cwd:import.meta.dirname,env:{...process.env,DF_LAB_NAME:lab,DF_ESTATE_DB:undefined},encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);assert.equal(basename(result.stdout),`estate-${lab}.sqlite`);paths.push(result.stdout);
  }
  assert.equal(new Set(paths).size,Object.keys(config.labs).length);
});
