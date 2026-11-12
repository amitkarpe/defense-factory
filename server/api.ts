import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { parseImport,compareImport } from './import.ts';
import type { MiddlewareHandler } from 'hono';
import { list, facets } from './store.ts';
import type { DatabaseSync } from 'node:sqlite';
const lockLive: MiddlewareHandler = async (c,next) => c.req.query('mode') === 'LIVE' ? c.json({error:'Live mode locked'},403) : next();
export function createApi(db: DatabaseSync, pageOrigin = 'http://127.0.0.1:4400') {
  const app = new Hono();
  app.use('*',cors({origin:pageOrigin,allowMethods:['GET','POST'],allowHeaders:['Content-Type','Authorization']}));
  app.use('*',async (c,next) => {
    if (!['127.0.0.1','localhost'].includes(new URL(c.req.url).hostname)) return c.json({error:'Local access only'},403);
    const origin = c.req.header('Origin');
    if (origin && origin !== pageOrigin) return c.json({error:'Origin refused'},403);
    await next();
  });
  app.get('/estate/health',c => c.json({ok:true,mode:'MOCK'}));
  // A decoded 1 MiB CSV can expand sixfold in JSON (control character escapes).
  app.use('/estate/import',bodyLimit({maxSize:6*1024*1024+65536}));
  app.post('/estate/import',async c => {
    if (!c.req.header('Content-Type')?.startsWith('application/json')) return c.json({error:'JSON required'},415);
    try {
      const {csv,mapping} = await c.req.json();
      if (mapping) return c.json(compareImport(db,csv,mapping));
      const parsed = parseImport(csv);
      return c.json({columns:parsed.columns,mapping:parsed.mapping,rows:parsed.rows.length});
    } catch {return c.json({error:'CSV could not be read. Check the file size, rows and column mapping.'},400);}
  });
  // LIVE stays locked until M5 lifts it here, in one place, for every estate read.
  app.use('/estate/resources',lockLive);
  app.use('/estate/facets',lockLive);
  app.get('/estate/resources',c => {
    try { return c.json(list(db,new URL(c.req.url).searchParams)); }
    catch { return c.json({error:'Invalid estate query'},400); }
  });
  app.get('/estate/facets',c => {
    try { return c.json(facets(db,c.req.query('mode') ?? 'MOCK')); }
    catch { return c.json({error:'Invalid estate query'},400); }
  });
  app.onError((error,c) => { console.error('Estate request failed:',error.message); return c.json({error:'Estate request failed'},500); });
  return app;
}
