import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {aws,checkAccount,PROFILE,REGION} from '../bridge/aws.ts';
import {LAB} from '../bridge/lab.ts';
import {makeToken,privatePath} from './private.ts';
import {ownsBucket} from './live.ts';
const action=process.argv[2];
if(action==='fixtures'){
  process.umask(0o077);
  const dir=process.env.DF_ESTATE_PROOF_OUT!;privatePath(join(dir,'proof.json'));
  const write=(name:string,data:unknown)=>writeFileSync(join(dir,name),JSON.stringify(data),{mode:0o600,flag:'wx'});
  write('people.json',{people:[{name:'Sample requester',role:'ops',email:'requester@example.test'},{name:'Sample approver',role:'manager',email:'approver@example.test'}]});
  write('cognito.json',{clientId:'estateclient0000',region:'ap-southeast-1'});makeToken();
}else{
  assert.equal(PROFILE,'lab');assert.equal(REGION,'ap-southeast-1');assert.ok(!process.env.DF_AWS_COMMAND);
  await checkAccount(true);
  const buckets=(await aws<{Buckets:{Name:string}[]}>(['s3api','list-buckets','--prefix',`defense-factory-${LAB.name}-sample-`,'--bucket-region',REGION,'--page-size','1000'])).Buckets;
  if(action==='preflight'||action==='zero'){assert.equal(buckets.length,0);console.log(`${action}: 0 test buckets (AWS readback)`);}
  else if(action==='planted'){
    assert.equal(buckets.length,2);
    for(const b of buckets){
      const tags=(await aws<{TagSet:{Key:string;Value:string}[]}>(['s3api','get-bucket-tagging','--bucket',b.Name])).TagSet;
      const versioning=await aws<{Status?:string}|null>(['s3api','get-bucket-versioning','--bucket',b.Name]);
      console.log({ownershipMatched:ownsBucket(b.Name,tags),versioningReplyWasNull:versioning===null,tagKeys:tags.map(t=>t.Key).sort()});
      assert.ok(ownsBucket(b.Name,tags));
    }
  }
  else if(action==='readback'){
    assert.equal(buckets.length,2);
    for(const b of buckets){
      const tags=(await aws<{TagSet:{Key:string;Value:string}[]}>(['s3api','get-bucket-tagging','--bucket',b.Name])).TagSet;
      for(const key of ['project','owner','environment','purpose','TTL','Name','created'])assert.ok(tags.some(t=>t.Key===key));
      assert.ok(tags.some(t=>t.Key==='Owner'&&t.Value===process.env.DF_LAB_OWNER));
      assert.equal((await aws<{Status?:string}>(['s3api','get-bucket-versioning','--bucket',b.Name])).Status,'Enabled');
    }
    console.log('readback: 2 owned test buckets, versioning Enabled; seven project tags verified');
  }else throw new Error('Unknown proof action');
}
