// Issue #152: metadata only. No deletes, tag writes, object reads or secret reads.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {PRICE} from '../../app/src/core/costs.ts';

const REGION='ap-southeast-1';
export const PRICE_URL='https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/Asia%20Pacific%20(Singapore)/Linux/index.json';
const READS=new Set([
  'sts get-caller-identity','ec2 describe-instances','ec2 describe-volumes',
  's3api list-buckets','s3api get-bucket-tagging','iam list-roles','iam list-role-tags',
  'cloudformation describe-stacks',
  ...['list-agent-runtimes','get-agent-runtime','list-memories','get-memory','list-gateways',
    'list-browsers','list-code-interpreters','list-tags-for-resource'].map(x=>`bedrock-agentcore-control ${x}`),
]);
type Json=Record<string,any>;
export type Read=(args:string[])=>Promise<Json>;
export type Row={type:string;name:string;project:string;region:string;age:string;cost:string;note:string};
export class ReadError extends Error {}

export function readArgs(args:string[]):string[] {
  if(!READS.has(args.slice(0,2).join(' ')))throw new ReadError('Operation is not in the read-only list');
  return [...args,'--profile','lab','--region',REGION,'--output','json','--no-cli-pager'];
}
export function readEnvironment(env:NodeJS.ProcessEnv):NodeJS.ProcessEnv {
  if(Object.keys(env).some(k=>k.startsWith('AWS_ENDPOINT_URL')&&env[k]))throw new ReadError('Custom AWS endpoints are not allowed');
  if(env.DF_LAB_PROFILE&&env.DF_LAB_PROFILE!=='lab')throw new ReadError('Only profile lab is allowed');
  const copy={...env,AWS_PROFILE:'lab',AWS_DEFAULT_PROFILE:'lab',AWS_MAX_ATTEMPTS:'2',AWS_RETRY_MODE:'standard',AWS_EC2_METADATA_DISABLED:'true'};
  for(const key of ['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_SESSION_TOKEN','AWS_SECURITY_TOKEN'])delete copy[key];
  return copy;
}
export function awsReader(env:NodeJS.ProcessEnv=process.env):Read {
  const safe=readEnvironment(env);
  return async args=>{
    try {
      const {stdout}=await promisify(execFile)('aws',readArgs(args),{env:safe,timeout:90_000,maxBuffer:32*1024*1024});
      const data=JSON.parse(stdout);
      if(!data||typeof data!=='object'||Array.isArray(data))throw new ReadError('Invalid JSON reply');
      if(data.NextToken||data.nextToken||data.IsTruncated)throw new ReadError('Incomplete pagination');
      return data;
    }catch(e){
      if(e instanceof ReadError)throw e;
      // Never echo raw CLI stderr, command arguments or AWS resource identifiers.
      const code=String((e as Json).stderr??'').match(/\(([A-Za-z][A-Za-z0-9]+)\)/)?.[1];
      throw new ReadError(code??'Read failed or timed out');
    }
  };
}
export async function verifyAccount(read:Read,expected:string):Promise<string> {
  if(!/^\d{12}$/.test(expected))throw new ReadError('Expected lab account file is missing or invalid');
  const identity=await read(['sts','get-caller-identity']);
  if(identity.Account!==expected)throw new ReadError('Account does not match the lab account on file');
  return expected;
}
export async function linuxRates():Promise<Map<string,number>> {
  const response=await fetch(PRICE_URL,{signal:AbortSignal.timeout(20_000)});
  if(!response.ok)throw new ReadError('Public price feed unavailable');
  let bytes=Buffer.from(await response.arrayBuffer());
  if(bytes[0]===31&&bytes[1]===139)bytes=gunzipSync(bytes);
  const data=JSON.parse(bytes.toString());
  const rows=Object.values(data.regions?.['Asia Pacific (Singapore)']??{}) as Json[];
  const rates=new Map(rows.filter(x=>x['Operating System']==='Linux'&&x['Pre Installed S/W']==='NA'&&Number(x.price)>0).map(x=>[x['Instance Type'],Number(x.price)]));
  if(!rates.size)throw new ReadError('Public price feed shape changed');
  return rates;
}
const tags=(value:any):Record<string,string>=>Array.isArray(value)?Object.fromEntries(value.map(x=>[x.Key,x.Value])):value??{};
const list=(data:Json,key:string):Json[]=>{if(!Array.isArray(data[key]))throw new ReadError('List reply missing expected rows');return data[key];};
function age(value:unknown,now:Date):string {
  if(!value)return 'unknown';
  const date=typeof value==='number'?new Date(value*1000):new Date(String(value));
  const days=(now.getTime()-date.getTime())/86400000;
  return Number.isFinite(days)&&days>=0?`${Math.floor(days)} days`:'unknown';
}
export function volumeCost(v:Json):string {
  const rate=PRICE.disk[v.VolumeType];
  if(rate===undefined)return 'unknown (volume type)';
  const base=v.Size*rate;
  // Extra gp3 provisioned performance is not included in the existing shared rate table.
  const extra=v.VolumeType==='gp3'&&(v.Iops>3000||v.Throughput>125);
  return `${extra?'>= ':''}$${base.toFixed(2)}${extra?' (extra performance unknown)':''}`;
}
export function computeCost(i:Json,rates:Map<string,number>):string {
  const state=i.State?.Name;
  if(['stopped','terminated'].includes(state))return '$0.00 compute';
  const rate=rates.get(i.InstanceType);
  const linux=!i.Platform&&(i.PlatformDetails===undefined||i.PlatformDetails==='Linux/UNIX');
  if(!rate||!linux||i.InstanceLifecycle||i.Placement?.Tenancy!=='default')return 'unknown (compute pricing)';
  return `~$${(rate*730).toFixed(2)} compute`;
}

export async function inventory(read:Read,account:string,rates:Map<string,number>,now=new Date()) {
  const rows:Row[]=[];let complete=true,excluded=0;
  const warn=(name:string,e:unknown)=>{complete=false;rows.push({type:'Coverage',name,project:'not checked',region:REGION,age:'unknown',cost:'unknown',note:e instanceof ReadError?e.message:'Read failed'});};
  const add=(type:string,name:string,value:any,created:unknown,cost:string,note='',region=REGION)=>{
    const t=tags(value);
    if(t.project==='defense-factory'){excluded++;return;}
    rows.push({type,name,project:t.project??'(missing)',region,age:age(created,now),cost,note});
  };
  const group=async(name:string,run:()=>Promise<void>)=>{try{await run();}catch(e){warn(name,e);}};
  const tagRead=async(args:string[],key:string,emptyCode?:string)=>{
    try{const data=await read(args);if(!Object.hasOwn(data,key)||!data[key]||typeof data[key]!=='object')throw new ReadError('Tag reply missing expected tags');return tags(data[key]);}
    catch(e){if(emptyCode&&e instanceof ReadError&&e.message===emptyCode)return {};throw e;}
  };
  await group('EC2',async()=>{
    const data=await read(['ec2','describe-instances']);let n=0;
    for(const r of list(data,'Reservations'))for(const i of list(r,'Instances')){n++;add('EC2',tags(i.Tags).Name||`EC2 ${n}`,i.Tags,i.LaunchTime,computeCost(i,rates),`${i.InstanceType}; ${i.State?.Name}; age since latest launch, not creation; EBS separate`);}
  });
  await group('EBS',async()=>{
    const data=await read(['ec2','describe-volumes']);let n=0;
    for(const v of list(data,'Volumes')){n++;add('EBS',tags(v.Tags).Name||`EBS ${n}`,v.Tags,v.CreateTime,volumeCost(v),`${v.Size} GiB ${v.VolumeType}; ${v.State}`);}
  });
  await group('S3',async()=>{
    const data=await read(['s3api','list-buckets','--bucket-region',REGION,'--page-size','1000']);
    for(const b of list(data,'Buckets'))await group(`S3 tags: ${b.Name}`,async()=>{
      const t=await tagRead(['s3api','get-bucket-tagging','--bucket',b.Name,'--expected-bucket-owner',account],'TagSet','NoSuchTagSet');
      add('S3',b.Name,t,b.CreationDate,'unknown (storage and requests)','CreationDate can change after bucket changes; no objects read');
    });
  });
  await group('IAM roles',async()=>{
    const data=await read(['iam','list-roles']);
    for(const r of list(data,'Roles'))await group(`IAM tags: ${r.RoleName}`,async()=>{
      const t=await tagRead(['iam','list-role-tags','--role-name',r.RoleName],'Tags');
      add('IAM role',r.RoleName,t,r.CreateDate,'$0.00 direct','Attached services billed separately','global');
    });
  });
  await group('CloudFormation',async()=>{
    const data=await read(['cloudformation','describe-stacks']);
    for(const s of list(data,'Stacks'))add('CloudFormation',s.StackName,s.Tags,s.CreationTime,'$0.00 direct','AWS-native stack metadata; child resources billed separately');
  });
  const service='bedrock-agentcore-control';
  const specs=[
    {label:'runtime',op:'list-agent-runtimes',key:'agentRuntimes',arn:'agentRuntimeArn',name:'agentRuntimeName',id:'agentRuntimeId'},
    {label:'gateway',op:'list-gateways',key:'items',arn:'gatewayArn',name:'name',id:'gatewayId'},
    {label:'memory',op:'list-memories',key:'memories',arn:'arn',name:'name',id:'id'},
    {label:'browser',op:'list-browsers',key:'browserSummaries',arn:'browserArn',name:'name',id:'browserId'},
    {label:'code interpreter',op:'list-code-interpreters',key:'codeInterpreterSummaries',arn:'codeInterpreterArn',name:'name',id:'codeInterpreterId'},
  ];
  for(const s of specs)await group(`AgentCore ${s.label}`,async()=>{
    const data=await read([service,s.op,...(['browser','code interpreter'].includes(s.label)?['--type','CUSTOM']:[])]);let n=0;
    for(const item of list(data,s.key))await group(`AgentCore ${s.label} ${item[s.name]||++n} metadata`,async()=>{
      let created=item.createdAt,name=item[s.name];
      if(s.label==='runtime')created=(await read([service,'get-agent-runtime','--agent-runtime-id',item[s.id],'--query','{createdAt:createdAt}'])).createdAt;
      if(s.label==='memory')name=(await read([service,'get-memory','--memory-id',item[s.id],'--view','without_decryption','--query','{name:memory.name}'])).name;
      const arn=item[s.arn]??`arn:aws:bedrock-agentcore:${REGION}:${account}:gateway/${item[s.id]}`;
      const t=await tagRead([service,'list-tags-for-resource','--resource-arn',arn],'tags');
      add(`AgentCore ${s.label}`,name||`${s.label} ${n}`,t,created,'unknown (usage)','Usage and linked services not read');
    });
  });
  rows.sort((a,b)=>a.type.localeCompare(b.type)||a.name.localeCompare(b.name));
  return {rows,complete,excluded};
}
export function clean(value:string):string {
  return value.replace(/\d{12}/g,'<account>').replace(/arn:[^\s]+/g,'<resource>')
    .replace(/\b(?:i|vol|snap|ami|vpc|sg|subnet)-[a-f0-9]{8,17}\b/g,'<resource>')
    .replace(/[\r\n\t]/g,' ').replace(/`/g,"'").replace(/\|/g,'\\|');
}
export function markdown(result:Awaited<ReturnType<typeof inventory>>,now=new Date()):string {
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',dateStyle:'medium',timeStyle:'short'}).format(now);
  return [
    `# Lab leftovers — ${time} SGT`,
    '',`READ ONLY · profile lab · account <account> · Singapore (${REGION}) and global IAM. Other regions and resource types are not checked.`,
    `Exact project=defense-factory excluded: ${result.excluded}. Coverage: ${result.complete?'complete for listed types':'PARTIAL — see Coverage rows'}. Missing tags do not prove ownership or permission to delete.`,
    'AgentCore scope: runtimes, gateways, memories, custom browsers and custom code interpreters; other AgentCore subtypes are not checked.',
    'Estimates are USD/month, before credits/tax/discounts. EC2: 730 hours at public Linux On-Demand rates, storage/IP/CPU credits excluded. EBS: existing shared PRICE rates; extra provisioned performance is a lower bound. No account bill or usage data is read; unknown means unknown, never zero.',
    '', '| Type | Name | Project tag | Region | Age | Est. USD/month | Notes |',
    '|---|---|---|---|---|---|---|',
    ...result.rows.map(r=>'| '+[r.type,r.name,r.project,r.region,r.age,r.cost,r.note].map(x=>'`'+clean(x)+'`').join(' | ')+' |'),
    ...(result.rows.length?[]:['| Coverage | No matching resources | — | ap-southeast-1 / global | — | — | All listed reads succeeded |']),
    '',`Price source: [AWS public EC2 feed](${PRICE_URL}); EBS rates: app/src/core/costs.ts PRICE.`,
    'AWS resources changed: 0. No object bodies or memory events are read. Only inventory fields are shown; policies, environment variables and secret values are never printed or stored.', '',
  ].join('\n');
}
async function main(){
  const read=awsReader();
  const expected=(await readFile(process.env.DF_LAB_ACCOUNT_FILE??`${homedir()}/.config/defense-factory/lab-account`,'utf8')).trim();
  const account=await verifyAccount(read,expected);
  let rates=new Map<string,number>();
  try{rates=await linuxRates();}catch{console.error('Public EC2 price feed unavailable; compute estimates will be unknown.');}
  const result=await inventory(read,account,rates);
  process.stdout.write(markdown(result));
  if(!result.complete)process.exitCode=2;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(e=>{console.error(`STOP: ${e instanceof ReadError?e.message:'Inventory could not run; check local account file and lab access'}`);process.exitCode=1;});
}
