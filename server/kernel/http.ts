// The HTTP shell every module plugs into: loopback only, known origins only, one error shape, the actor on every request.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Refusal, type Db, type Mode } from './db.ts';
import type { Actor, AuthPort } from './auth.ts';
import type { ServerModule } from './module.ts';

export type Env = { Variables: { db: Db; mode: Mode; actor: Actor } };
export interface Kernel { stores: Partial<Record<Mode, Db>>; auth: AuthPort; origins: string[]; modules: ServerModule[] }

export function createApp(kernel: Kernel) {
  const app = new Hono<Env>();
  app.use('*', cors({ origin: kernel.origins, allowMethods: ['GET', 'POST', 'DELETE'], allowHeaders: ['Content-Type', 'x-df-person', 'x-df-mode'] }));
  app.use('*', async (c, next) => {
    if (!['127.0.0.1', 'localhost'].includes(new URL(c.req.url).hostname)) throw new Refusal(403, 'Local access only');
    const origin = c.req.header('Origin');
    if (origin && !kernel.origins.includes(origin)) throw new Refusal(403, 'Origin refused');
    // The mode picks a whole database. There is no "mode" column to forget in a query.
    const mode = (c.req.header('x-df-mode') ?? 'MOCK') as Mode;
    const db = mode === 'MOCK' || mode === 'LIVE' ? kernel.stores[mode] : undefined;
    if (!db) throw new Refusal(403, 'Live mode is locked');
    const actor = kernel.auth.actor(name => c.req.header(name));
    if (!actor) throw new Refusal(401, 'Choose a person first');
    c.set('db', db); c.set('mode', mode); c.set('actor', actor);
    await next();
  });
  const api = new Hono<Env>();
  for (const m of kernel.modules) m.routes?.(api);
  app.route('/api', api);
  app.notFound(c => c.json({ error: 'Not found' }, 404));
  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json({ error: error.message }, error.status);
    console.error('Request failed:', error.message);
    return c.json({ error: 'The server could not answer' }, 500);
  });
  return app;
}
