import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,chmodSync,mkdirSync,symlinkSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {makeToken,authorized,privatePath} from './private.ts';
import {openStore} from './store.ts';
import {createApi} from './api.ts';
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
