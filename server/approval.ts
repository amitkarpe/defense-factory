import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {Resource} from './store.ts';
import {LAB} from '../bridge/lab.ts';
export type Actor={name:string;role:'ops'|'manager'};
export function approvalSchema(db:DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,mode TEXT,requester TEXT,state TEXT,items TEXT,approver TEXT,result TEXT);`);
}
export function plansFor(db:DatabaseSync,mode:'MOCK'|'LIVE') {
  const pending=db.prepare("SELECT * FROM plans WHERE mode=? AND state='pending' ORDER BY rowid").all(mode);
  const recent=db.prepare("SELECT * FROM plans WHERE mode=? AND state!='pending' ORDER BY rowid DESC LIMIT 20").all(mode);
  return [...pending,...recent].map(p=>({...p,items:JSON.parse(String(p.items)),result:p.result?JSON.parse(String(p.result)):null}));
}
function log(db:DatabaseSync,action:string,actor:Actor,detail:unknown) {
  db.prepare('INSERT INTO events(mode,action,actor,detail) VALUES (?,?,?,?)').run('MOCK',action,actor.name,JSON.stringify(detail));
}
export function retirePlan(db:DatabaseSync,mode:'MOCK'|'LIVE',actor:Actor,id:string) {
  const changed=db.prepare("UPDATE plans SET state='stale' WHERE mode=? AND id=? AND state='pending'").run(mode,id);
  if(Number(changed.changes)!==1)throw new Error('Plan is not pending');
  db.prepare('INSERT INTO events(mode,action,actor,detail) VALUES (?,?,?,?)').run(mode,'stale-plan',actor.name,JSON.stringify({id}));
  return {id,state:'stale',result:[]};
}
export function propose(db:DatabaseSync,actor:Actor,input:unknown) {
  if(actor.role!=='ops')throw new Error('A requester proposes');
  if(!Array.isArray(input)||input.length<1||input.length>100)throw new Error('Select 1–100 findings');
  const seen=new Set<string>();
  const items=input.map(item=>{
    if(!item||typeof item.id!=='string'||!Number.isSafeInteger(item.revision)||seen.has(item.id))throw new Error('Invalid selection');
    seen.add(item.id);
    const row=db.prepare("SELECT * FROM resources WHERE mode='MOCK' AND id=?").get(item.id) as Resource|undefined;
    if(!row||row.revision!==item.revision||row.finding!=='Needs fix')throw new Error('Selection changed. Refresh first');
    return row;
  });
  const id=randomUUID();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO plans VALUES (?,?,?,?,?,?,?)').run(id,'MOCK',actor.name,'pending',JSON.stringify(items),null,null);
    log(db,'proposed',actor,{id,count:items.length});db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return {id};
}
export function approve(db:DatabaseSync,actor:Actor,id:string) {
  if(actor.role!=='manager')throw new Error('An approver approves');
  const plan=db.prepare("SELECT * FROM plans WHERE id=? AND mode='MOCK'").get(id);
  if(!plan||plan.state!=='pending')throw new Error('Plan is not pending');
  if(plan.requester===actor.name)throw new Error('A different person must approve');
  const items=JSON.parse(String(plan.items)) as Resource[];
  db.exec('BEGIN IMMEDIATE');
  try {
    for(const item of items) {
      const row=db.prepare("SELECT * FROM resources WHERE mode='MOCK' AND id=?").get(item.id);
      if(!row||row.revision!==item.revision||row.finding!=='Needs fix'){
        const retired=retirePlan(db,'MOCK',actor,id);db.exec('COMMIT');return retired;
      }
    }
    db.prepare('UPDATE plans SET state=?,approver=? WHERE id=?').run('running',actor.name,id);
    log(db,'TEST approval by agent or sample person',actor,{id,count:items.length});
    for(const item of items)db.prepare("UPDATE resources SET finding='Compliant',revision=revision+1 WHERE mode='MOCK' AND id=? AND revision=?").run(item.id,item.revision);
    log(db,'bulk-fixed',actor,{id,count:items.length});
    const result=items.map(item=>db.prepare("SELECT id,name,finding,revision FROM resources WHERE mode='MOCK' AND id=?").get(item.id));
    if(result.some(row=>row?.finding!=='Compliant'))throw new Error('Readback failed');
    db.prepare('UPDATE plans SET state=?,result=? WHERE id=?').run('done',JSON.stringify(result),id);
    log(db,'rechecked',actor,{id,count:result.length});db.exec('COMMIT');
    return {id,state:'done',result};
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export async function bridgeActor(token:string):Promise<Actor> {
  if(!token||token.length>100)throw new Error('Sign in first');
  const port=LAB.bridge;
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Bridge port invalid');
  const response=await fetch(`http://127.0.0.1:${port}/api/signin/me`,{method:'POST',headers:{'Content-Type':'application/json','x-defense-factory':'page','x-df-session':token},body:'{}',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new Error('Sign in first');
  const actor=await response.json() as Actor;
  if(!actor.name||!['ops','manager'].includes(actor.role))throw new Error('Role not allowed');
  return {name:actor.name,role:actor.role};
}
