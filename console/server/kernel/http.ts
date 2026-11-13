// The HTTP shell that every module plugs into (docs/foundation/M1.md, section 3.1).
// The order of checks is fixed, and the first check that fails gives the answer:
//   HTTP guards (403, 405, 413, 415) -> mode (400) -> who acts (401, 503) -> role (403) -> the handler.
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { can, policyOf, Refusal, type AuthPort, type Policy } from './auth.ts';
import { wrongMode, type Mode } from './mode.ts';
import type { Env, Handler, RouteRow, ServerModule } from './module.ts';

export interface Kernel {
  mode: Mode;
  auth: AuthPort;
  modules: ServerModule[];
  /** The exact Host values this server answers to, for example 127.0.0.1:4408 and localhost:4408. */
  hosts: string[];
  /** The exact origins of the console page. */
  origins: string[];
}

export const MAX_BODY = 1024 * 1024;
/** Every POST must carry this header. A plain form of another site cannot set it. */
export const PAGE_HEADER = 'x-df-console';
const NOT_ALLOWED = 'Not allowed.';
const MODULE_ID = /^[a-z][a-z0-9]{1,19}$/;

export interface App {
  app: Hono<Env>;
  /** Every route this server has, with its action. Tests and /v1/meta read it. */
  routes: RouteRow[];
  policy: Policy;
}

export function createApp(kernel: Kernel): App {
  const policy = policyOf(kernel.modules);
  const routes: RouteRow[] = [];
  const app = new Hono<Env>();

  // 1. HTTP guards. Nothing after this line runs for a request from another host, origin or kind of client.
  app.use('*', async (c, next) => {
    c.header('cache-control', 'no-store');
    if (!kernel.hosts.includes(c.req.header('host') ?? '')) throw new Refusal(403, NOT_ALLOWED);
    const origin = c.req.header('origin');
    if (origin !== undefined && !kernel.origins.includes(origin)) throw new Refusal(403, NOT_ALLOWED);
    await next();
  });
  app.use(
    '*',
    cors({
      origin: kernel.origins,
      allowMethods: ['GET', 'POST'],
      allowHeaders: ['content-type', PAGE_HEADER, 'x-df-session', 'x-df-person', 'idempotency-key'],
    }),
  );
  app.use('*', async (c, next) => {
    const method = c.req.method;
    if (method !== 'GET' && method !== 'POST') throw new Refusal(405, NOT_ALLOWED);
    if (method === 'POST') {
      if (c.req.header(PAGE_HEADER) !== 'page') throw new Refusal(403, NOT_ALLOWED);
      const type = c.req.header('content-type') ?? '';
      if (!type.startsWith('application/json')) throw new Refusal(415, 'Send JSON.');
    }
    await next();
  });
  app.use(
    '*',
    bodyLimit({
      maxSize: MAX_BODY,
      onError: () => {
        throw new Refusal(413, 'Too much data.');
      },
    }),
  );

  // 2. Mode. A request cannot pick it. It can only be refused for naming another one.
  app.use('*', async (c, next) => {
    for (const asked of c.req.queries('mode') ?? []) {
      if (asked !== kernel.mode) throw new Refusal(400, wrongMode(kernel.mode));
    }
    await next();
  });

  // 3. Who acts.
  app.use('*', async (c, next) => {
    c.set('actor', await kernel.auth.actor((name) => c.req.header(name)));
    await next();
  });

  // 4. Routes. The role check is the first check of every module route.
  const add = (module: ServerModule, method: 'GET' | 'POST', path: string, action: string, run: Handler) => {
    if (!path.startsWith(`/v1/${module.id}/`)) {
      throw new Error(`${module.id}: the route ${path} must start with /v1/${module.id}/`);
    }
    if (!Object.hasOwn(module.actions ?? {}, action)) {
      throw new Error(
        `${module.id}: the route ${path} names the action "${action}", which is not in its actions.`,
      );
    }
    if (routes.some((r) => r.method === method && r.path === path)) {
      throw new Error(`${module.id}: the route ${method} ${path} is declared twice.`);
    }
    routes.push({ method, path, action, module: module.id });
    app.on(
      method,
      path,
      async (c, next) => {
        if (!can(policy, c.var.actor.role, action)) throw new Refusal(403, 'Your role may not do this.');
        await next();
      },
      run,
    );
  };

  routes.push({ method: 'GET', path: '/v1/meta', action: null, module: 'kernel' });
  app.get('/v1/meta', (c) =>
    c.json({ mode: kernel.mode, actor: c.var.actor, policy, modules: kernel.modules.map((m) => m.id) }),
  );
  for (const m of kernel.modules) {
    if (!MODULE_ID.test(m.id) || m.id === 'meta') throw new Error(`"${m.id}" cannot be a module id.`);
    m.routes?.({
      get: (path, action, run) => add(m, 'GET', path, action, run),
      query: (path, action, run) => add(m, 'POST', path, action, run),
    });
  }

  app.notFound((c) => c.json({ error: 'Not found.' }, 404));
  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json({ error: error.message }, error.status);
    console.error('Console request failed:', error instanceof Error ? error.message : error);
    return c.json({ error: 'The server could not answer.' }, 500);
  });
  return { app, routes, policy };
}
