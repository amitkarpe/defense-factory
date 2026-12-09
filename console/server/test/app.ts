// One console server inside the test process, with the test module, a temporary database and, in MOCK, the mock provider.
import { authFor, type AuthPort } from '../kernel/auth.ts';
import { bridgePort } from '../kernel/bridge.ts';
import { createApp } from '../kernel/http.ts';
import type { Mode } from '../kernel/mode.ts';
import type { ServerModule } from '../kernel/module.ts';
import { MOCK_PROVIDER } from '../modules/automation/index.ts';
import { MOCK_PROVIDER as DEFERRALS_MOCK } from '../modules/deferrals/index.ts';
import { MOCK_PROVIDER as OWNERS_MOCK } from '../modules/owners/index.ts';
import { MOCK_PROVIDER as ANSWERS_MOCK } from '../modules/answers/index.ts';
import { OPERATIONS_MOCK } from '../modules/operations/index.ts';
import { demoModule, mockProvider } from './demo.ts';
import { tempStore } from './store.ts';

export const HOST = '127.0.0.1:4408';
export const ORIGIN = 'http://127.0.0.1:4407';

interface Call {
  url: string;
  headers: Record<string, string>;
  method?: string;
  body?: string;
}
/** A stand-in for the bridge: it records each call and answers with what the test gives. */
export function fakeBridge(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const ask = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: String(url), headers, method: init?.method, body: init?.body as string });
    return answer();
  }) as typeof fetch;
  return { ask, calls };
}
export const person = (name: string, role: string) => () => Response.json({ name, role, email: null });

/** `more`: other test modules for this server, beside the demo module. */
export function server(
  mode: Mode,
  ask?: typeof fetch,
  auth?: AuthPort,
  more: ServerModule[] = [],
  targets?: { name: string; bridgeUrl: string }[],
) {
  const demo = demoModule();
  const config = mode === 'MOCK' ? { mode } : { mode, bridgeUrl: 'http://127.0.0.1:4401' };
  const modules = [demo.module, ...more];
  const store = tempStore(mode, modules);
  const mock = mockProvider();
  const built = createApp({
    mode,
    auth: auth ?? authFor(config, ask),
    bridge:
      mode === 'LIVE' ? bridgePort({ bridgeUrl: 'http://127.0.0.1:4401', targets, fetch: ask }) : undefined,
    modules,
    hosts: [HOST, 'localhost:4408'],
    origins: [ORIGIN, 'http://localhost:4407'],
    store,
    label: 'TEST',
    provider:
      mode === 'MOCK'
        ? {
            ...mock.provider,
            ...MOCK_PROVIDER,
            ...OPERATIONS_MOCK,
            ...DEFERRALS_MOCK,
            ...OWNERS_MOCK,
            ...ANSWERS_MOCK,
          }
        : undefined,
  });
  // LIVE: the server follows its sources every few seconds. Here, before each request, so a test sees what it wrote.
  const call = async (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) => (
    built.follow(),
    built.app.request(`http://${HOST}${path}`, { ...init, headers: { host: HOST, ...headers } })
  );
  return { ...built, call, ran: demo.ran, store, applied: mock.calls };
}
export const post = (body = '{}'): RequestInit => ({ method: 'POST', body });
export const PAGE = { 'x-df-console': 'page', 'content-type': 'application/json' };
export const error = async (r: Response): Promise<string> => ((await r.json()) as { error: string }).error;
