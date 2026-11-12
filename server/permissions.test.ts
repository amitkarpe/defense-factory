import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,chmodSync,statSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout} from 'node:timers/promises';
test('real server keeps database, WAL and SHM private in an existing public directory',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'df-estate-permissions-'));chmodSync(dir,0o755);
  const path=join(dir,'estate.sqlite');
  const child=spawn(process.execPath,['index.ts'],{cwd:import.meta.dirname,env:{...process.env,DF_ESTATE_DB:path,DF_ESTATE_PORT:'0'},stdio:'ignore'});
  try{
    const until=Date.now()+10000;
    while(!existsSync(path+'-shm')&&Date.now()<until&&child.exitCode===null)await setTimeout(25);
    for(const file of [path,path+'-wal',path+'-shm'])assert.equal(statSync(file).mode&0o777,0o600);
  }finally{if(child.exitCode===null){const exited=once(child,'exit');child.kill('SIGTERM');await exited;}rmSync(dir,{recursive:true});}
});
