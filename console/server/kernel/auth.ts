// Who acts, and what a role may do (docs/foundation/M1.md, sections 3.2 and 3.3).
// The server decides. The page reads the same table from /v1/meta only to hide buttons.
// Role names appear in this file and in each module's actions.ts, and nowhere else (rule 2).

export const ROLES = ['reader', 'ops', 'manager'] as const;
export type Role = (typeof ROLES)[number];
export interface Actor {
  name: string;
  role: Role;
}

/** A refusal that the page may show as it is, with its HTTP status. */
export class Refusal extends Error {
  status: 400 | 401 | 403 | 404 | 405 | 409 | 413 | 415 | 503;
  constructor(status: Refusal['status'], message: string) {
    super(message);
    this.status = status;
  }
}

/** No named person: this Mac's page may read, as in the old app. */
export const READER: Actor = { name: 'This Mac', role: 'reader' };
/** What a signed-out reader sees in place of the words of work that failed (they can hold a file path). */
export const HIDDEN_ERROR = 'The work did not complete. Sign in to see why.';

/** The one door for "who acts". It gets the request's headers and nothing else. */
export interface AuthPort {
  actor(header: (name: string) => string | undefined): Promise<Actor>;
  /** MOCK only: the sample people that the page may name. A LIVE server has none. */
  people?: readonly Actor[];
  /** LIVE only: one step of the bridge's sign-in (M3 slice 1). The answer of `password` and `verify` has a token. */
  signIn?(step: SignInStep, body: Record<string, string>): Promise<Record<string, unknown>>;
  /** LIVE only: ends the bridge's session of this token. False when the bridge did not confirm it. */
  signOut?(token: string): Promise<boolean>;
}

/** The steps of the bridge's sign-in. `enrol-challenge` and `register`: a new passkey, with a one-time code. */
export type SignInStep = 'password' | 'challenge' | 'verify' | 'enrol-challenge' | 'register';
/** The bridge's session token of a request. The console's cookie holds only its own id; http.ts maps it. */
export const tokenOf = (header: (name: string) => string | undefined): string | undefined =>
  header('x-df-session') || undefined;

// ---------- MOCK: sample people ----------

/** Demonstration identity. It exists only in a MOCK server. */
export const SAMPLE_PEOPLE: Actor[] = [
  { name: 'Ben Tan', role: 'ops' },
  { name: 'Asha Rao', role: 'ops' },
  { name: 'Mei Lin', role: 'manager' },
  { name: 'Dev Kumar', role: 'manager' },
];

/** MOCK: the page names a sample person in x-df-person. No name is the reader. An unknown name is refused. */
export function samplePeople(people: Actor[] = SAMPLE_PEOPLE): AuthPort {
  // A Map: a name like "constructor" must not read the prototype.
  const byName = new Map(people.map((p) => [p.name, p]));
  return {
    people,
    actor: async (header) => {
      const raw = header('x-df-person');
      if (raw === undefined || raw === '') return READER;
      let name = '';
      try {
        name = decodeURIComponent(raw).slice(0, 80);
      } catch {
        /* not a name */
      }
      const person = byName.get(name);
      if (!person) throw new Refusal(401, 'This sample person is not on the list.');
      return person;
    },
  };
}

// ---------- LIVE: the bridge answers for the session ----------

export interface BridgeOptions {
  /** The old bridge on this Mac, for example http://127.0.0.1:4401 */
  bridgeUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const CANNOT_CHECK = 'Cannot check who you are. The sign-in service on this Mac does not answer.';

/**
 * LIVE: the page never names the person. With no session token the actor is the reader, and x-df-person is ignored.
 * With a token, the bridge says who it is (POST /api/signin/me, with the bridge's own header and JSON rules).
 * A request that brought a token never falls back to the reader: an unknown token is 401, no answer is 503.
 */
export function bridgeSession(options: BridgeOptions): AuthPort {
  const ask = options.fetch ?? fetch;
  const url = `${options.bridgeUrl}/api/signin/me`;
  const post = (path: string, body: unknown, token?: string) =>
    ask(`${options.bridgeUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-defense-factory': 'page',
        ...(token ? { 'x-df-session': token } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  return {
    // The bridge checks the password or the passkey and keeps the session. Its refusal (400, 401, 403, 404) is
    // passed on with its own words; anything else is "the sign-in service does not answer".
    signIn: async (step, body) => {
      let answer: Response;
      try {
        answer = await post(`/api/signin/${step}`, body);
      } catch {
        throw new Refusal(503, CANNOT_CHECK);
      }
      const json = (await answer.json().catch(() => null)) as Record<string, unknown> | null;
      if (answer.status === 200 && json && typeof json === 'object') return json;
      const said = typeof json?.error === 'string' && json.error.length <= 300 ? json.error : '';
      if (said && [400, 401, 403, 404].includes(answer.status))
        throw new Refusal(answer.status as 400 | 401 | 403 | 404, said);
      throw new Refusal(503, CANNOT_CHECK);
    },
    signOut: async (token) => {
      const answer = await post('/api/signin/out', { token }).catch(() => undefined);
      return answer?.status === 200;
    },
    actor: async (header) => {
      const token = tokenOf(header);
      if (token === undefined || token === '') return READER;
      if (token.length > 100) throw new Refusal(401, 'Not signed in.');
      let answer: Response;
      try {
        answer = await ask(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-defense-factory': 'page', 'x-df-session': token },
          body: '{}',
          signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
        });
      } catch {
        throw new Refusal(503, CANNOT_CHECK);
      }
      if (answer.status === 401) throw new Refusal(401, 'Not signed in.');
      if (answer.status !== 200) throw new Refusal(503, CANNOT_CHECK);
      let person: { name?: unknown; role?: unknown };
      try {
        person = (await answer.json()) as { name?: unknown; role?: unknown };
      } catch {
        throw new Refusal(503, CANNOT_CHECK);
      }
      const { name, role } = person ?? {};
      // The bridge knows two roles. Anything else is an answer that this server does not understand.
      if (typeof name !== 'string' || !name || name.length > 80 || (role !== 'ops' && role !== 'manager')) {
        throw new Refusal(503, CANNOT_CHECK);
      }
      return { name, role };
    },
  };
}

/** What a server of each mode is given at start. A MOCK server has no bridge address at all. */
export type AuthConfig = { mode: 'MOCK' } | { mode: 'LIVE'; bridgeUrl: string };

/** The part that answers "who acts" for this mode. MOCK never gets a way to call the bridge. */
export function authFor(config: AuthConfig, ask?: typeof fetch): AuthPort {
  if (config.mode === 'MOCK') return samplePeople();
  return bridgeSession({ bridgeUrl: config.bridgeUrl, fetch: ask });
}

// ---------- the one policy table ----------

/** Action to the roles that may do it. Each module gives its rows in its actions.ts. */
export type Policy = Record<string, readonly Role[]>;

/** Modules name actions, not roles. These two grants implement M1's read/personal-write policy. */
export function namedActions(actions: { read: readonly string[]; write: readonly string[] }): Policy {
  return Object.fromEntries([
    ...actions.read.map((action) => [action, ROLES]),
    ...actions.write.map((action) => [action, ['ops', 'manager'] as const]),
  ]);
}

/** Joins the modules' rows into the one table, and checks them. A bad row stops the start. */
export function policyOf(modules: { id: string; actions?: Policy }[]): Policy {
  const table: Policy = Object.create(null) as Policy;
  for (const m of modules) {
    for (const [action, roles] of Object.entries(m.actions ?? {})) {
      if (!action.startsWith(`${m.id}.`))
        throw new Error(`The action "${action}" must start with "${m.id}."`);
      if (action in table) throw new Error(`The action "${action}" is declared twice.`);
      for (const role of roles) {
        if (!ROLES.includes(role))
          throw new Error(`The action "${action}" names the unknown role "${role}".`);
      }
      table[action] = [...roles];
    }
  }
  return table;
}

/** True when the table has the action and allows the role. An action that is not in the table is never allowed. */
export const can = (policy: Policy, role: Role, action: string): boolean =>
  Object.hasOwn(policy, action) && policy[action].includes(role);
