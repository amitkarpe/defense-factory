import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bodyLimit } from 'hono/body-limit';
import { parseImport,compareImport } from './import.ts';
import { list } from './store.ts';
import type { DatabaseSync } from 'node:sqlite';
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
  app.use('/estate/import',bodyLimit({maxSize:1100000}));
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
