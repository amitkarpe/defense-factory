// Who acts, and what a role may do. The server decides; the page reads the same table only to hide buttons.
import type { MiddlewareHandler } from 'hono';
import { Refusal } from './db.ts';
import type { Env } from './http.ts';

export type Role = 'viewer' | 'ops' | 'manager';
export interface Actor { name: string; role: Role }

/** The one policy table: action -> roles. */
export const POLICY = {
  'estate.read': ['viewer', 'ops', 'manager'],
  'views.save': ['ops', 'manager'],
  'requests.create': ['ops'],
  'requests.decide': ['manager'],
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof POLICY;
export const can = (role: Role, action: Action) => (POLICY[action] as readonly Role[]).includes(role);

/** How the server learns who acts. MOCK: a sample person named in a header. Later: the bridge session, then a verified Cognito token. */
export interface AuthPort { actor(header: (name: string) => string | undefined): Actor | null }

export function samplePeople(people: Actor[]): AuthPort {
  const byName = new Map(people.map(p => [p.name, p])); // a Map: names like "constructor" must not read the prototype
  return { actor: header => byName.get(header('x-df-person') ?? '') ?? null };
}

/** The role check is the first check of a route, before any lookup. */
export const need = (action: Action): MiddlewareHandler<Env> => async (c, next) => {
  if (!can(c.var.actor.role, action)) throw new Refusal(403, WORDS[action]);
  await next();
};
const WORDS: Record<Action, string> = {
  'estate.read': 'Sign in to read the estate.',
  'views.save': 'A viewer cannot save a view.',
  'requests.create': 'Only an ops engineer can request a fix.',
  'requests.decide': 'Only a manager can approve or reject.',
};
