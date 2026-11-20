// The HTTP shell that every module plugs into (docs/foundation/M1.md, section 3.1).
// The order of checks is fixed, and the first check that fails gives the answer:
//   HTTP guards (403, 405, 413, 415) -> mode (400) -> who acts (401, 503) -> role (403)
//   -> for a command: is it open in this mode (409) -> input (400) -> repeat and revision (409).
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { randomBytes } from 'node:crypto';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  can,
  policyOf,
  READER,
  Refusal,
  tokenOf,
  type AuthPort,
  type Policy,
  type SignInStep,
} from './auth.ts';
import { BRIDGE_OPERATIONS, isBridgeOperation, type BridgeOperation } from '../../contract/operations.ts';
import type { Bridge, BridgePort } from './bridge.ts';
import type { Store } from './db.ts';
import { createJournal, requestsOf, type Journal, type Label } from './journal.ts';
import { wrongMode, type Mode } from './mode.ts';
import type {
  Command,
  Env,
  Handler,
  OperationCommand,
  Provider,
  ProviderRun,
  RouteRow,
  ServerModule,
} from './module.ts';

export interface Kernel {
  mode: Mode;
  auth: AuthPort;
  modules: ServerModule[];
  /** The exact Host values this server answers to, for example 127.0.0.1:4408 and localhost:4408. */
  hosts: string[];
  /** The exact origins of the console page. */
  origins: string[];
  /** The database of this mode, with its migrations applied. */
  store: Store;
  /** HUMAN or TEST: this server's own label for an approval. A request can never name it. */
  label: Label;
  /** The part that does a change outside this Mac. M1: a mock one in MOCK, and none in LIVE. */
  provider?: Provider;
  /** LIVE only: the seam to the old bridge (M3). A MOCK server never gets one. */
  bridge?: BridgePort;
}

export const MAX_BODY = 1024 * 1024;
/** Every POST must carry this header. A plain form of another site cannot set it. */
export const PAGE_HEADER = 'x-df-console';
const NOT_ALLOWED = 'Not allowed.';
const MODULE_ID = /^[a-z][a-z0-9]{1,19}$/;
const COMMAND_NAME = /^[a-z][a-z0-9-]{0,29}$/;
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const LIVE_CLOSED = 'Live changes still run in the old page.';
const NOT_REVOKED =
  'Signed out of this page. The sign-in service did not confirm the end of the session; it ends within 8 hours.';
const keep = { httpOnly: true, sameSite: 'Strict', path: '/' } as const;

export interface App {
  app: Hono<Env>;
  /** Every route this server has, with its action. Tests and /v1/meta read it. */
  routes: RouteRow[];
  policy: Policy;
  /** Every command of every module. */
  commands: Command[];
  journal: Journal;
  /** LIVE: each module takes what is new in the source it follows. The time of the last full follow is in /v1/meta. */
  follow(): void;
}

/** LIVE (M5, decision 1): each operation of the closed list posts its one bridge route, as the person who decided. */
function bridgeProvider(): Provider {
  return Object.fromEntries(
    (Object.keys(BRIDGE_OPERATIONS) as BridgeOperation[]).map((name) => [
      name,
      {
        apply: async (input: unknown, run: ProviderRun) => {
          if (!run.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
          // The target is the kernel's own field (see the command route): the bridge of that target runs it. It is
          // never sent on, and a name that is not a target is refused here, never sent to the default bridge.
          const { target, ...rest } = input as { target?: string };
          const bridge = target === undefined ? run.bridge : run.bridge.at(target);
          // A manager's own addition at the approval goes with the input; it was checked by the command.
          return bridge.post(name, { ...rest, ...run.decision });
        },
      },
    ]),
  );
}

export function createApp(kernel: Kernel): App {
  // A LIVE server is never given a provider. Its only one is the kernel's own (M5, decision 1): each operation of
  // the contract's closed list posts its one bridge route, with the session of the person who decided.
  if (kernel.mode === 'LIVE' && kernel.provider)
    throw new Error('A LIVE server gets no provider of its own: its changes go to the bridge list only.');
  if (kernel.mode === 'MOCK' && kernel.bridge) throw new Error('A MOCK server never gets the bridge.');
  const policy = policyOf(kernel.modules);
  const routes: RouteRow[] = [];
  const queryBudgets = new Map<string, number>();
  const commands: Command[] = [];
  const provider = kernel.mode === 'LIVE' ? bridgeProvider() : kernel.provider;
  const journal = createJournal(kernel.store, { label: kernel.label, provider });
  const app = new Hono<Env>();

  // Sessions (M3 slice 1). The cookie holds only a random id of this server; the bridge's token stays here, in
  // memory. Cookies are shared by every port of a host name, so the token never goes in one, and the name has
  // this server's port: two labs on one Mac keep their own sessions. A restart signs everybody out.
  const COOKIE = `df_console_session_${kernel.hosts[0]?.split(':').pop() ?? ''}`;
  const SESSION_MS = 8 * 3600_000;
  const sessions = new Map<string, { token: string; until: number }>();
  const sessionOf = (c: Context<Env>): string | undefined => {
    const id = getCookie(c, COOKIE);
    const kept = id ? sessions.get(id) : undefined;
    if (kept && kept.until > Date.now()) return kept.token;
    if (id) sessions.delete(id);
    return undefined;
  };
  /** The request's headers as the auth port reads them: the old header, or the token of the console's cookie. */
  const headersOf =
    (c: Context<Env>) =>
    (name: string): string | undefined =>
      name === 'x-df-session' ? (c.req.header(name) ?? sessionOf(c)) : c.req.header(name);
  const endSession = (c: Context<Env>): void => {
    const id = getCookie(c, COOKIE);
    if (id) sessions.delete(id);
    deleteCookie(c, COOKIE, keep);
  };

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
      // The page sends the session cookie (M3 slice 1).
      credentials: true,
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
  app.use('*', (c, next) =>
    bodyLimit({
      maxSize: queryBudgets.get(c.req.path) ?? MAX_BODY,
      onError: () => {
        throw new Refusal(413, 'Too much data.');
      },
    })(c, next),
  );

  // 2. Mode. A request cannot pick it. It can only be refused for naming another one.
  app.use('*', async (c, next) => {
    for (const asked of c.req.queries('mode') ?? []) {
      if (asked !== kernel.mode) throw new Refusal(400, wrongMode(kernel.mode));
    }
    await next();
  });

  // 3. Who acts. The sign-in routes skip it, so that an old cookie never blocks a new sign-in.
  app.use('*', async (c, next) => {
    const signing = c.req.path.startsWith('/v1/session/');
    c.set('actor', signing ? READER : await kernel.auth.actor(headersOf(c)));
    c.set('read', kernel.store.read);
    if (kernel.bridge) c.set('bridge', kernel.bridge(tokenOf(headersOf(c))));
    await next();
  });

  // 4. Routes. The role check is the first check of every module route.
  const add = (
    module: ServerModule,
    method: 'GET' | 'POST',
    path: string,
    action: string,
    run: Handler,
    changes = false,
  ) => {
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
    routes.push({ method, path, action, module: module.id, changes });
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

  // 5. Commands. After the role: is it open in this mode (409), then the input (400), then repeat and revision (409).
  const body = async (c: Parameters<Handler>[0]): Promise<Record<string, unknown>> => {
    const data: unknown = await c.req.json().catch(() => undefined);
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Refusal(400, 'Send a JSON object.');
    return data as Record<string, unknown>;
  };
  const open = (command: Command): void => {
    const here =
      command.modes.includes(kernel.mode) &&
      (command.kind === 'change' || (provider && Object.hasOwn(provider, command.operation)));
    if (!here)
      throw new Refusal(409, kernel.mode === 'LIVE' ? LIVE_CLOSED : 'This change is not open in this mode.');
  };
  const commandId = (data: Record<string, unknown>): string => {
    if (typeof data.command !== 'string' || data.command.length > 64)
      throw new Refusal(400, 'Name the request.');
    return data.command;
  };
  const addCommand = (module: ServerModule, command: Command) => {
    const name = command.action.slice(module.id.length + 1);
    if (!command.action.startsWith(`${module.id}.`) || !COMMAND_NAME.test(name)) {
      throw new Error(`${module.id}: "${command.action}" cannot be the action of a command.`);
    }
    // A command may run in LIVE only when it posts one route of the closed bridge list (M5). Everything else
    // stays MOCK only, as in M1.
    const bridged = command.kind === 'operation' && isBridgeOperation(command.operation);
    const modesOk = bridged
      ? command.modes.length > 0 && command.modes.every((m) => m === 'MOCK' || m === 'LIVE')
      : command.modes.length === 1 && command.modes[0] === 'MOCK';
    if (!modesOk) {
      throw new Error(
        `${module.id}: the command ${command.action} must be MOCK only, unless it is on the bridge list.`,
      );
    }
    if (
      command.kind === 'operation' &&
      command.readOnly &&
      !(bridged && BRIDGE_OPERATIONS[command.operation as BridgeOperation].readOnly)
    ) {
      throw new Error(
        `${module.id}: the command ${command.action} is not a read-only check on the bridge list.`,
      );
    }
    commands.push(command);
    add(
      module,
      'POST',
      `/v1/${module.id}/commands/${name}`,
      command.action,
      async (c) => {
        open(command);
        const key = c.req.header('idempotency-key') ?? '';
        if (!KEY.test(key)) throw new Refusal(400, 'The request needs an idempotency key.');
        const data = await body(c);
        let input = command.input(data.input);
        // A target (LIVE): the bridge of one account. Unknown is a 400, now, before anything is stored.
        if (data.target !== undefined) {
          if (typeof data.target !== 'string' || !c.var.bridge?.targets.includes(data.target))
            throw new Refusal(400, 'Unknown target.');
          if (typeof input !== 'object' || input === null) throw new Refusal(400, 'Unknown target.');
          input = { ...input, target: data.target } as typeof input;
        }
        const rev = data.rev;
        if (command.revision && !Number.isInteger(rev))
          throw new Refusal(400, 'Name the revision that you saw.');
        const request = {
          key,
          input,
          rev: command.revision ? (rev as number) : undefined,
          actor: c.var.actor,
        };
        const asked = journal.submit(command, request);
        // A read-only check runs at once, by the person who asked (M5, decision 2).
        if (command.kind === 'operation' && command.readOnly && asked.state === 'asked')
          return c.json({
            command: await journal.approve(command, {
              id: asked.id,
              actor: c.var.actor,
              bridge: c.var.bridge,
            }),
          });
        return c.json({ command: asked });
      },
      true,
    );
    if (command.kind !== 'operation') return;
    if (command.approve === command.action) {
      throw new Error(`${module.id}: the command ${command.action} needs another action for its approval.`);
    }
    const decide = (
      kind: 'approvals' | 'readbacks',
      action: string,
      run: (
        c: OperationCommand,
        r: {
          id: string;
          actor: Env['Variables']['actor'];
          bridge?: Bridge;
          decision?: Record<string, unknown>;
        },
      ) => Promise<unknown>,
    ) =>
      add(
        module,
        'POST',
        `/v1/${module.id}/${kind}/${name}`,
        action,
        async (c) => {
          open(command);
          const data = await body(c);
          const id = commandId(data);
          // What the approving person adds (M5): only a command that takes it, only at an approval.
          let decision: Record<string, unknown> | undefined;
          if (data.decision !== undefined) {
            if (kind !== 'approvals' || !command.decision)
              throw new Refusal(400, 'This request takes nothing more at its approval.');
            decision = command.decision(data.decision);
          }
          return c.json({
            command: await run(command, { id, actor: c.var.actor, bridge: c.var.bridge, decision }),
          });
        },
        true,
      );
    decide('approvals', command.approve, journal.approve);
    decide('readbacks', command.action, journal.readBack);
  };

  // M3 slice 3: the time of the last follow that read every source. The page shows it, so old data never looks current.
  let followedAt: string | null = null;
  const follow = (): void => {
    if (kernel.mode !== 'LIVE') return;
    try {
      for (const m of kernel.modules) m.follow?.((change) => kernel.store.tx(change));
      followedAt = new Date().toISOString();
    } catch (error) {
      // The code only: a path says where the home folder is.
      const code = (error as NodeJS.ErrnoException).code;
      console.error(
        'Follow: a source could not be read:',
        code ?? (error instanceof Error ? error.message : 'unknown'),
      );
    }
  };

  routes.push({ method: 'GET', path: '/v1/meta', action: null, module: 'kernel', changes: false });
  app.get('/v1/meta', (c) =>
    c.json({
      mode: kernel.mode,
      actor: c.var.actor,
      policy,
      modules: kernel.modules.map((m) => m.id),
      // MOCK: the sample people, for the page's person switch. LIVE: nobody, because the page never names anyone.
      people: kernel.mode === 'MOCK' ? (kernel.auth.people ?? []) : [],
      // LIVE: a session of the bridge named this person (the who-acts check passed with a token).
      signedIn: kernel.mode === 'LIVE' && Boolean(tokenOf(headersOf(c))),
      // LIVE: the data on the pages is as of this time. MOCK: null, the sample data does not change.
      followedAt,
    }),
  );
  // Sign-in (M3 slice 1). The bridge checks the password or the passkey; this server keeps its session token and
  // gives the page an HttpOnly cookie with an id only. MOCK has the sample people instead.
  const signIn = (step: SignInStep, fields: readonly string[]) => {
    const path = `/v1/session/${step}`;
    routes.push({ method: 'POST', path, action: null, module: 'kernel', changes: false });
    app.post(path, async (c) => {
      if (!kernel.auth.signIn) throw new Refusal(409, 'MOCK has no sign-in. Pick a sample person.');
      const data = await body(c);
      const sent = Object.fromEntries(fields.map((f) => [f, typeof data[f] === 'string' ? data[f] : '']));
      const { token, ...answer } = await kernel.auth.signIn(step, sent);
      // A challenge, or a new passkey (M5 slice 6): no session yet. The person signs in with the passkey next.
      if (step === 'challenge' || step === 'enrol-challenge') return c.json(answer);
      if (step === 'register') return c.json({ ok: true, name: answer.name });
      if (typeof token !== 'string' || !token) throw new Refusal(503, 'The sign-in service gave no session.');
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, { token, until: Date.now() + SESSION_MS });
      setCookie(c, COOKIE, id, { ...keep, maxAge: SESSION_MS / 1000 });
      return c.json({ name: answer.name, role: answer.role, method: answer.method, until: answer.until });
    });
  };
  signIn('password', ['email', 'password']);
  signIn('challenge', ['name']);
  signIn('verify', ['name', 'challenge', 'credentialId', 'clientDataJSON', 'authenticatorData', 'signature']);
  signIn('enrol-challenge', ['name', 'code']);
  signIn('register', ['name', 'code', 'challenge', 'credentialId', 'publicKey', 'clientDataJSON']);
  routes.push({ method: 'POST', path: '/v1/session/out', action: null, module: 'kernel', changes: false });
  app.post('/v1/session/out', async (c) => {
    const token = tokenOf(headersOf(c));
    const confirmed = !token || !kernel.auth.signOut || (await kernel.auth.signOut(token));
    // Signed out here in every case. When the bridge did not confirm, the person is told, and may sign out again.
    endSession(c);
    if (!confirmed) return c.json({ error: NOT_REVOKED }, 503);
    return c.json({ out: true });
  });
  for (const m of kernel.modules) {
    if (!MODULE_ID.test(m.id) || m.id === 'meta') throw new Error(`"${m.id}" cannot be a module id.`);
    m.routes?.({
      mode: kernel.mode,
      requests: (read, action) => {
        if (!action.startsWith(`${m.id}.`)) throw new Error(`${m.id}: it may list only its own requests.`);
        return requestsOf(read, action);
      },
      get: (path, action, run) => add(m, 'GET', path, action, run),
      query: (path, action, run, maxBody) => {
        if (maxBody !== undefined) {
          if (!Number.isInteger(maxBody) || maxBody < 1 || maxBody > 7 * MAX_BODY)
            throw new Error('Invalid query body budget.');
          queryBudgets.set(path, maxBody);
        }
        add(m, 'POST', path, action, run);
      },
    });
    for (const command of m.commands ?? []) addCommand(m, command);
  }

  app.notFound((c) => c.json({ error: 'Not found.' }, 404));
  app.onError((error, c) => {
    if (error instanceof Refusal) {
      // A session that the bridge no longer knows: the cookie goes, so the next request is the reader again.
      if (error.status === 401 && getCookie(c, COOKIE)) endSession(c);
      return c.json({ error: error.message }, error.status);
    }
    console.error('Console request failed:', error instanceof Error ? error.message : error);
    return c.json({ error: 'The server could not answer.' }, 500);
  });
  return { app, routes, policy, commands, journal, follow };
}
