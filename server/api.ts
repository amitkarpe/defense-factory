import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { parseImport,compareImport } from './import.ts';
import {approvalSchema,propose,approve,bridgeActor} from './approval.ts';
import type {Actor} from './approval.ts';
import { list } from './store.ts';
import type { DatabaseSync } from 'node:sqlite';
export function createApi(db: DatabaseSync, pageOrigin = 'http://127.0.0.1:4400') {
  const app = new Hono();
  approvalSchema(db);
  app.use('*',cors({origin:pageOrigin,allowMethods:['GET','POST'],allowHeaders:['Content-Type','Authorization','x-estate-person','x-df-session']}));
  app.use('*',async (c,next) => {
    if (!['127.0.0.1','localhost'].includes(new URL(c.req.url).hostname)) return c.json({error:'Local access only'},403);
    const origin = c.req.header('Origin');
    if (origin && origin !== pageOrigin) return c.json({error:'Origin refused'},403);
    await next();
  });
  app.get('/estate/health',c => c.json({ok:true,mode:'MOCK'}));
  app.use('/estate/*',bodyLimit({maxSize:1100000}));
  app.use('/estate/*',async(c,next)=>{
    if(c.req.method==='POST'&&!c.req.header('Content-Type')?.startsWith('application/json'))return c.json({error:'JSON required'},415);
    await next();
  });
  const actorOf=async(c:{req:{header:(name:string)=>string|undefined}}):Promise<Actor>=>{
    const sample=c.req.header('x-estate-person');
    if(sample==='requester')return {name:'Sample requester',role:'ops'};
    if(sample==='approver')return {name:'Sample approver',role:'manager'};
    return bridgeActor(c.req.header('x-df-session')??'');
  };
  app.get('/estate/plans',c=>c.json({data:db.prepare("SELECT * FROM plans WHERE mode='MOCK' ORDER BY rowid DESC LIMIT 20").all().map(p=>({...p,items:JSON.parse(String(p.items)),result:p.result?JSON.parse(String(p.result)):null})),events:db.prepare("SELECT * FROM events WHERE mode='MOCK' ORDER BY seq DESC LIMIT 30").all()}));
  app.post('/estate/plans',async c=>{
    try {const actor=await actorOf(c);const body=await c.req.json();return c.json({data:propose(db,actor,body.resources)},201);}
    catch{db.prepare('INSERT INTO events(mode,action,actor,detail) VALUES (?,?,?,?)').run('MOCK','proposal-refused','unverified','{}');return c.json({error:'Proposal refused. Sign in as requester and refresh the selection.'},403);}
  });
  app.post('/estate/plans/:id/approve',async c=>{
    try {const actor=await actorOf(c);return c.json(approve(db,actor,c.req.param('id')));}
    catch{db.prepare('INSERT INTO events(mode,action,actor,detail) VALUES (?,?,?,?)').run('MOCK','approval-refused','unverified','{}');return c.json({error:'Approval refused. Use a different approver; the frozen selection must still match.'},403);}
  });
  app.post('/estate/import',async c => {
    if (!c.req.header('Content-Type')?.startsWith('application/json')) return c.json({error:'JSON required'},415);
    try {
      const {csv,mapping} = await c.req.json();
      if (mapping) return c.json(compareImport(db,csv,mapping));
      const parsed = parseImport(csv);
      return c.json({columns:parsed.columns,mapping:parsed.mapping,rows:parsed.rows.length});
    } catch {return c.json({error:'CSV could not be read. Check the file size, rows and column mapping.'},400);}
  });
  app.get('/estate/resources',c => {
    if (c.req.query('mode') === 'LIVE') return c.json({error:'Live mode locked'},403);
    try { return c.json(list(db,new URL(c.req.url).searchParams)); }
    catch { return c.json({error:'Invalid estate query'},400); }
  });
  app.onError((_error,c) => c.json({error:'Estate request failed'},500));
  return app;
}
