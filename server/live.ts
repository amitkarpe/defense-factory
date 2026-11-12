import {randomUUID,createHash} from 'node:crypto';
import {readFileSync,lstatSync} from 'node:fs';
import {homedir} from 'node:os';
import type {DatabaseSync} from 'node:sqlite';
import {aws,checkAccount,PROFILE,REGION} from '../bridge/aws.ts';
import {LAB} from '../bridge/lab.ts';
import {ACCOUNT_FILE,session,sessionName} from '../bridge/identity.ts';
import type {Actor} from './approval.ts';
import {retirePlan} from './approval.ts';
import type {Resource} from './store.ts';
const owner=()=>process.env.DF_LAB_OWNER??LAB.name;
export function liveSchema(db:DatabaseSync) {
  const old=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='live_refs'").get();
  if(old&&!/UNIQUE\s*\(\s*type\s*,\s*ref\s*\)/i.test(String(old.sql))){
    db.exec('BEGIN IMMEDIATE');
    try{
      db.exec(`ALTER TABLE live_refs RENAME TO live_refs_legacy;
        CREATE TABLE live_refs(id TEXT PRIMARY KEY,type TEXT,ref TEXT,fingerprint TEXT,writable INTEGER,UNIQUE(type,ref));
        INSERT INTO live_refs SELECT id,type,ref,fingerprint,writable FROM live_refs_legacy;
        DROP TABLE live_refs_legacy; COMMIT;`);
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  db.exec(`CREATE TABLE IF NOT EXISTS live_refs(id TEXT PRIMARY KEY,type TEXT,ref TEXT,fingerprint TEXT,writable INTEGER,UNIQUE(type,ref));
    CREATE TABLE IF NOT EXISTS live_plan_refs(plan TEXT,id TEXT,fingerprint TEXT,PRIMARY KEY(plan,id));`);
}
export const findLiveRef=(db:DatabaseSync,type:string,ref:string)=>db.prepare('SELECT * FROM live_refs WHERE type=? AND ref=?').get(type,ref);
export const asApprover=<T>(actor:Actor,work:()=>T):T=>session.run({name:sessionName(actor.name,process.env.DF_ESTATE_TEST==='1'),began:Date.now()},work);
async function account() {
  if(PROFILE!=='lab'||REGION!=='ap-southeast-1'||process.env.DF_AWS_COMMAND||Object.keys(process.env).some(k=>k.startsWith('AWS_ENDPOINT_URL')&&process.env[k]))throw new Error('Lab profile only');
  await checkAccount(true);
}
export function requireLock() {
  const path=`${process.env.DF_LAB_LOCK_DIR??`${homedir()}/.AGENTS-temp/defense-factory/locks`}/${LAB.name}.lock`;
  if(!lstatSync(path).isFile())throw new Error('Lab lock required');
  const text=readFileSync(path,'utf8');
  if(!text.startsWith(owner()+' ')||!text.trim().endsWith(' buckets'))throw new Error('This worker must own the bucket lock');
}
type Tag={Key:string;Value:string};
export function ownsBucket(name:string,tags:Tag[]) {
  const t=new Map(tags.map(t=>[t.Key,t.Value]));
  return name.startsWith(`defense-factory-${LAB.name}-sample-`)&&t.get('project')==='defense-factory'&&t.get('Lab')===LAB.name&&t.get('Owner')===owner()&&t.get('owner')==='amit'&&t.get('environment')==='lab'&&t.get('purpose')==='s3-sample'&&t.get('Name')===name&&!!t.get('created')&&!!t.get('TTL')&&/^\d{4}-\d{2}-\d{2}$/.test(t.get('TTL')!)&&t.get('TTL')!>=new Date().toISOString().slice(0,10);
}
const expectedOwner=()=>{const value=readFileSync(ACCOUNT_FILE,'utf8').trim();if(!/^\d{12}$/.test(value))throw new Error('Lab identity file invalid');return value;};
async function inspectBucket(name:string) {
  const tags=(await aws<{TagSet:Tag[]}>(['s3api','get-bucket-tagging','--bucket',name,'--expected-bucket-owner',expectedOwner()])).TagSet;
  if(!ownsBucket(name,tags))throw new Error('Not a test bucket owned by this worker');
  const versioning=(await aws<{Status?:string}|null>(['s3api','get-bucket-versioning','--bucket',name,'--expected-bucket-owner',expectedOwner()]))??{};
  const fingerprint=createHash('sha256').update(JSON.stringify({tags:[...tags].sort((a,b)=>a.Key.localeCompare(b.Key)),versioning})).digest('hex');
  return {fingerprint,on:versioning.Status==='Enabled'};
}
function event(db:DatabaseSync,action:string,actor:string,detail:unknown) {
  db.prepare('INSERT INTO events(mode,action,actor,detail) VALUES (?,?,?,?)').run('LIVE',action,actor,JSON.stringify(detail));
}
export async function refreshLive(db:DatabaseSync) {
  await account();
  const buckets=await aws<{Buckets:{Name:string}[]}>(['s3api','list-buckets','--bucket-region',REGION,'--page-size','1000']);
  const groups=await aws<{SecurityGroups:{GroupId:string}[]}>(['ec2','describe-security-groups']);
  const roles=await aws<{Roles:{RoleName:string}[]}>(['iam','list-roles']);
  const instances=await aws<{Reservations:{Instances:{InstanceId:string;State:{Name:string}}[]}[]}>(['ec2','describe-instances']);
  const inventory=[...buckets.Buckets.map(b=>({type:'S3',ref:b.Name})),...groups.SecurityGroups.map(g=>({type:'SG',ref:g.GroupId})),...roles.Roles.map(r=>({type:'IAM',ref:r.RoleName})),...instances.Reservations.flatMap(r=>r.Instances).filter(i=>i.State.Name!=='terminated').map(i=>({type:'EC2',ref:i.InstanceId}))];
  const rows=[];
  for(const item of inventory) {
    const prior=findLiveRef(db,item.type,item.ref);
    const id=prior?String(prior.id):randomUUID();
    const old=db.prepare("SELECT * FROM resources WHERE mode='LIVE' AND id=?").get(id);
    let finding='Read only · not checked',fingerprint='',writable=0;
    if(item.type==='S3'&&item.ref.startsWith(`defense-factory-${LAB.name}-sample-`)) {
      try{const state=await inspectBucket(item.ref);finding=state.on?'Versioning on':'Needs fix';fingerprint=state.fingerprint;writable=1;}catch{/* Not proven ours: stays read only and unchecked. */}
    }
    const name=old?String(old.name):`${writable?'Test bucket':item.type+' item'} ${id.slice(0,8)}`;
    rows.push({...item,id,name,finding,fingerprint,writable,revision:Number(old?.revision??1)+(prior&&prior.fingerprint!==fingerprint?1:0)});
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec("DELETE FROM resources WHERE mode='LIVE'");
    for(const r of rows) {
      db.prepare('INSERT OR REPLACE INTO live_refs VALUES (?,?,?,?,?)').run(r.id,r.type,r.ref,r.fingerprint,r.writable);
      db.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?,?)').run(r.id,'LIVE','Lab account',r.type,r.name,r.finding,r.revision);
    }
    event(db,'inventory-read','Estate reader',{count:rows.length});db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return {count:rows.length,at:new Date().toISOString()};
}
export function proposeLive(db:DatabaseSync,actor:Actor,input:unknown) {
  requireLock();
  if(actor.role!=='ops'||!Array.isArray(input)||!input.length||input.length>100)throw new Error('Requester selects 1–100 test findings');
  const seen=new Set<string>();
  const items=input.map(i=>{
    if(!i||typeof i.id!=='string'||seen.has(i.id))throw new Error('Invalid selection');seen.add(i.id);
    const r=db.prepare("SELECT * FROM resources WHERE mode='LIVE' AND id=?").get(i.id) as Resource|undefined;
    const ref=db.prepare('SELECT * FROM live_refs WHERE id=?').get(i.id);
    if(!r||r.revision!==i.revision||r.finding!=='Needs fix'||!ref?.writable||r.type!=='S3')throw new Error('Read-only or stale selection');
    return r;
  });
  const id=randomUUID();db.exec('BEGIN IMMEDIATE');
  try{
    db.prepare('INSERT INTO plans VALUES (?,?,?,?,?,?,?)').run(id,'LIVE',actor.name,'pending',JSON.stringify(items),null,null);
    for(const item of items)db.prepare('INSERT INTO live_plan_refs SELECT ?,id,fingerprint FROM live_refs WHERE id=?').run(id,item.id);
    event(db,'proposed',actor.name,{id,count:items.length});db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return {id};
}
export async function approveLive(db:DatabaseSync,actor:Actor,id:string) {
  requireLock();await account();
  if(actor.role!=='manager')throw new Error('An approver approves');
  const plan=db.prepare("SELECT * FROM plans WHERE mode='LIVE' AND id=?").get(id);
  if(!plan||plan.state!=='pending'||plan.requester===actor.name)throw new Error('A different person approves a pending plan');
  const items=JSON.parse(String(plan.items)) as Resource[];
  const refs=[];
  for(const item of items) {
    const ref=db.prepare('SELECT r.*,p.fingerprint approved FROM live_refs r JOIN live_plan_refs p ON p.id=r.id WHERE p.plan=? AND r.id=?').get(id,item.id);
    const row=db.prepare("SELECT * FROM resources WHERE mode='LIVE' AND id=?").get(item.id);
    let matches=false;
    if(ref&&row&&ref.type==='S3'&&ref.writable===1&&row.finding==='Needs fix'&&row.revision===item.revision){
      try{matches=(await inspectBucket(String(ref.ref))).fingerprint===ref.approved;}catch{/* An unprovable selection must be proposed again. */}
    }
    if(!matches){
      db.exec('BEGIN IMMEDIATE');
      try{const retired=retirePlan(db,'LIVE',actor,id);db.exec('COMMIT');return retired;}
      catch(error){db.exec('ROLLBACK');throw error;}
    }
    refs.push(ref!);
  }
  // Durable one-shot consumption before the first AWS write. A crash or unknown result cannot replay this plan.
  const claimed=db.prepare("UPDATE plans SET state=?,approver=?,result=? WHERE id=? AND state='pending'").run('running',actor.name,'[]',id);
  if(Number(claimed.changes)!==1)throw new Error('Plan already consumed');
  event(db,process.env.DF_ESTATE_TEST==='1'?'TEST approval by agent':'approved',actor.name,{id,count:items.length,operation:'enable versioning on owned empty test buckets'});
  const result:{name:string;finding:string}[]=[];
  try {
    for(let i=0;i<items.length;i++) {
      requireLock();await account();
      const name=String(refs[i].ref);
      if((await inspectBucket(name)).fingerprint!==refs[i].approved)throw new Error('Selection changed');
      await aws(['s3api','put-bucket-versioning','--bucket',name,'--versioning-configuration','Status=Enabled','--expected-bucket-owner',expectedOwner()]);
      const state=await inspectBucket(name);
      if(!state.on)throw new Error('AWS readback did not confirm');
      result.push({name:items[i].name,finding:'Versioning on'});
      db.prepare("UPDATE resources SET finding='Versioning on',revision=revision+1 WHERE mode='LIVE' AND id=?").run(items[i].id);
      db.prepare('UPDATE live_refs SET fingerprint=? WHERE id=?').run(state.fingerprint,items[i].id);
      db.prepare('UPDATE plans SET result=? WHERE id=?').run(JSON.stringify(result),id);
      event(db,'rechecked',actor.name,{id,name:items[i].name});
    }
    db.prepare("UPDATE plans SET state='done' WHERE id=?").run(id);
    return {id,state:'done',result};
  }catch{
    db.prepare("UPDATE plans SET state='unknown' WHERE id=?").run(id);
    event(db,'stopped-no-retry',actor.name,{id,confirmed:result.length,total:items.length});
    return {id,state:'unknown',result};
  }
}
