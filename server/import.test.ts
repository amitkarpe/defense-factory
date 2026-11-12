import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from './store.ts';
import {parseImport,compareImport} from './import.ts';
import {createApi} from './api.ts';
test('CSV mapping, quoted names, bounded comparison, duplicate and gone scope',() => {
  const db=openStore();
  try {
    const csv='Bucket name,Account name,Resource type\r\nmock-1-s3-0002,Account 01,S3\r\n"new,bucket",Account 01,S3\r\nmock-1-s3-0002,Account 01,S3';
    const p=parseImport(csv);
    assert.deepEqual(p.mapping,{account:1,type:2,name:0});
    const result=compareImport(db,csv,p.mapping);
    assert.equal(result.known,1);assert.equal(result.new,1);assert.equal(result.gone,999);assert.equal(result.duplicates,1);assert.equal(result.proposals.length,1);
    assert.equal(db.prepare('SELECT count(*) n FROM resources').get()!.n,10600);
    assert.throws(() => compareImport(db,csv,{account:0,type:0,name:0}));
    assert.throws(() => parseImport('x'.repeat(1024*1024+1)));
    assert.throws(() => parseImport('a,b,c\n"unclosed,b,c'));
    assert.throws(() => compareImport(db,'account,type,name\nAccount 01,S3,arn:bad',{account:0,type:1,name:2}));
  }finally{db.close();}
});
test('a valid sub-1-MiB CSV survives JSON quote expansion at the HTTP boundary',async()=>{
  const db=openStore();
  try{
    const csv='account,type,name\n'+('"'+'""'.repeat(400)+'",S3,new\n').repeat(1200);
    const body=JSON.stringify({csv});
    assert.ok(Buffer.byteLength(csv)<=1024*1024);assert.ok(Buffer.byteLength(body)>1100000);
    const response=await createApi(db).request('http://localhost/estate/import',{method:'POST',headers:{'Content-Type':'application/json'},body});
    assert.equal(response.status,200);
  }finally{db.close();}
});
