// Safety rule (docs/TESTING.md): No IDs or secrets in output. Here: output has no account number or identifier; a denied or partial read is never a false empty inventory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clean,computeCost,inventory,markdown,readArgs,readEnvironment,ReadError,verifyAccount,volumeCost,type Read} from './leftovers.ts';

const account='1'.repeat(12),date='2026-11-01T00:00:00Z',now=new Date('2026-11-13T00:00:00Z');
const rates=new Map([['t3.micro',0.01]]);
const project=(value:string)=>[{Key:'project',Value:value}];
function fixture():Read {
  return async args=>{
    const op=args.slice(0,2).join(' ');
    readArgs(args); // Every fixture call must be an explicitly allowed metadata read.
    const data:Record<string,any>={
      'ec2 describe-instances':{Reservations:[{Instances:[
        {Tags:project('defense-factory'),InstanceType:'t3.micro',State:{Name:'running'},Placement:{Tenancy:'default'},LaunchTime:date},
        {Tags:[{Key:'Name',Value:`old-${account}`}],InstanceType:'t3.micro',State:{Name:'running'},Placement:{Tenancy:'default'},LaunchTime:date},
      ]}]},
      'ec2 describe-volumes':{Volumes:[{Size:10,VolumeType:'gp3',Iops:3000,Throughput:125,CreateTime:date,State:'available',Tags:project('old-project')}]},
      's3api list-buckets':{Buckets:[{Name:'old-bucket',CreationDate:date}]},
      'iam list-roles':{Roles:[{RoleName:'old-role',CreateDate:date}]},
      'iam list-role-tags':{Tags:[]},
      'cloudformation describe-stacks':{Stacks:[{StackName:'old-stack',Tags:project('OldProject'),CreationTime:date}]},
      'bedrock-agentcore-control list-agent-runtimes':{agentRuntimes:[{agentRuntimeArn:'runtime-arn',agentRuntimeId:'runtime-id',agentRuntimeName:'old-runtime'}]},
      'bedrock-agentcore-control get-agent-runtime':{createdAt:date},
      'bedrock-agentcore-control list-memories':{memories:[{id:'memory-id',arn:'memory-arn',createdAt:date}]},
      'bedrock-agentcore-control get-memory':{name:'old-memory'},
      'bedrock-agentcore-control list-gateways':{items:[{gatewayId:'gateway-id',name:'old-gateway',createdAt:date}]},
      'bedrock-agentcore-control list-browsers':{browserSummaries:[{browserArn:'browser-arn',name:'old-browser',createdAt:date}]},
      'bedrock-agentcore-control list-code-interpreters':{codeInterpreterSummaries:[]},
      'bedrock-agentcore-control list-tags-for-resource':{tags:{}},
    };
    if(op==='s3api get-bucket-tagging')throw new ReadError('NoSuchTagSet');
    if(!(op in data))throw new Error(`Unexpected fixture read: ${op}`);
    return structuredClone(data[op]);
  };
}
test('inventory covers every requested service, excludes exact project tag, and renders one safe table',async()=>{
  const calls:string[][]=[];const read=fixture();
  const result=await inventory(async args=>{calls.push(args);return read(args);},account,rates,now);
  assert.equal(result.complete,true);assert.equal(result.excluded,1);
  assert.equal(result.rows.length,9);
  for(const type of ['EC2','EBS','S3','IAM role','CloudFormation','AgentCore runtime','AgentCore memory','AgentCore gateway','AgentCore browser'])assert(result.rows.some(r=>r.type===type));
  assert(result.rows.every(r=>r.project!=='defense-factory'));
  assert(result.rows.some(r=>r.project==='(missing)'));
  assert(result.rows.some(r=>r.age==='12 days'));
  const md=markdown(result,now);
  assert(!md.includes(account));assert(md.includes('<account>'));assert(md.includes('SGT'));
  assert.equal(md.match(/\|---/g)?.length,7);
  assert.equal(result.rows.find(r=>r.type==='S3')?.cost,'unknown (storage and requests)');
  assert(calls.some(c=>c.includes('--expected-bucket-owner')&&c.includes(account)));
  assert(calls.some(c=>c.includes('--bucket-region')&&c.includes('ap-southeast-1')));
  assert(calls.some(c=>c.includes('get-memory')&&c.includes('without_decryption')));
  assert(calls.some(c=>c.includes('get-agent-runtime')&&c.includes('{createdAt:createdAt}')));
});
test('denied and malformed reads are partial, not a false empty inventory',async()=>{
  const read=fixture();
  const result=await inventory(async args=>{
    if(args[1]==='describe-volumes')return {};
    if(args[1]==='get-bucket-tagging')throw new ReadError('AccessDenied');
    if(args[1]==='list-agent-runtimes')throw new ReadError('SubscriptionRequiredException');
    return read(args);
  },account,rates,now);
  assert.equal(result.complete,false);
  const md=markdown(result,now);
  assert(md.includes('PARTIAL'));assert(md.includes('AccessDenied'));assert(md.includes('missing expected rows'));
  assert(!result.rows.some(r=>r.type==='S3')); // No tag read: cannot classify as untagged.
  assert(!md.includes('No matching resources'));
});
test('account and profile boundaries refuse before inventory; CLI has only fixed reads',async()=>{
  let calls=0;
  const read:Read=async()=>{calls++;return {Account:account};};
  await assert.rejects(verifyAccount(read,''));assert.equal(calls,0);
  await assert.rejects(verifyAccount(read,'2'.repeat(12)));assert.equal(calls,1);
  await verifyAccount(read,account);
  for(const op of [['ec2','terminate-instances'],['s3api','put-bucket-tagging'],['iam','delete-role'],['sts','assume-role']])assert.throws(()=>readArgs(op));
  const args=readArgs(['ec2','describe-instances']);
  assert.deepEqual(args.slice(-7),['--profile','lab','--region','ap-southeast-1','--output','json','--no-cli-pager']);
  assert.throws(()=>readEnvironment({DF_LAB_PROFILE:'amit'}));
  assert.throws(()=>readEnvironment({AWS_ENDPOINT_URL_S3:'http://example.invalid'}));
  const env=readEnvironment({AWS_PROFILE:'amit',AWS_ACCESS_KEY_ID:'test-only',AWS_SECRET_ACCESS_KEY:'test-only',AWS_SESSION_TOKEN:'test-only'});
  assert.equal(env.AWS_PROFILE,'lab');assert(!env.AWS_ACCESS_KEY_ID&&!env.AWS_SECRET_ACCESS_KEY&&!env.AWS_SESSION_TOKEN);
});
test('cost estimates separate stopped compute and storage, and never guess unknown prices',()=>{
  assert.equal(computeCost({State:{Name:'stopped'}},rates),'$0.00 compute');
  const i={State:{Name:'running'},Placement:{Tenancy:'default'},InstanceType:'t3.micro'};
  assert.equal(computeCost(i,rates),'~$7.30 compute');
  assert.match(computeCost({...i,InstanceLifecycle:'spot'},rates),/unknown/);
  assert.match(computeCost({...i,Platform:'windows'},rates),/unknown/);
  assert.match(computeCost(i,new Map()),/unknown/);
  assert.equal(volumeCost({Size:10,VolumeType:'gp3'}),'$0.96');
  assert.match(volumeCost({Size:10,VolumeType:'gp3',Iops:6000}),/>= \$0.96/);
  assert.match(volumeCost({Size:10,VolumeType:'future-type'}),/unknown/);
});
test('Markdown strips identifiers, account numbers and table-breaking data',()=>{
  assert.equal(clean(`old-${account}`),'old-<account>');
  assert.equal(clean('i-'+ 'a'.repeat(17)),'<resource>');
  assert.equal(clean(`arn:aws:iam::${account}:role/private`),'<resource>');
  assert.equal(clean('a|b\nc`d'),'a\\|b c\'d');
});
