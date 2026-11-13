// The two seams that Refine gives the page: where data comes from, and what the person may do.
// Both sit on the one door (door.ts). No part and no module knows an address rule or a role.
import type { AccessControlProvider, DataProvider, GetListParams } from '@refinedev/core';
import { joinValues } from '../../../../contract/values.ts';
import type { Door } from './door.ts';

/** What GET /v1/meta answers. The page reads the policy table only to hide what the server would refuse. */
export interface Meta {
  mode: string;
  actor: { name: string; role: string };
  policy: Record<string, readonly string[]>;
  modules: string[];
  /** MOCK only: the sample people that the page may name. */
  people: { name: string; role: string }[];
  /** LIVE only: a person signed in to this page (M3 slice 1). */
  signedIn: boolean;
  /** LIVE: the time the server last read the lab's log into its database (M3 slice 3). MOCK: null. */
  followedAt: string | null;
}

/** LIVE: older than this, the time of the data shows as a warning. The server reads the log every 5 seconds. */
export const STALE_MS = 60_000;
/** LIVE: how old the data on the pages is. `at` is null before the server could read the lab's log. */
export const freshness = (at: string | null, now: number): 'none' | 'fresh' | 'stale' =>
  at === null ? 'none' : now - Date.parse(at) > STALE_MS ? 'stale' : 'fresh';

/** The same question as the server's `can`. The server asks it again for every request. */
export const allowed = (meta: Meta, action: string): boolean =>
  Object.hasOwn(meta.policy, action) && meta.policy[action].includes(meta.actor.role);

/** Free text travels as the filter named `q`. Every other filter is a list of wanted values. */
export const SEARCH = 'q';

/** The address of one page of a list, in the list contract (docs/foundation/M1.md, section 5.2). */
export function listPath({ resource, pagination, sorters, filters }: GetListParams): string {
  const size = pagination?.pageSize ?? 100;
  const params = new URLSearchParams();
  params.set('offset', String(((pagination?.currentPage ?? 1) - 1) * size));
  params.set('limit', String(size));
  if (sorters?.length) {
    if (sorters.length > 1) throw new Error('A list has one sort.');
    params.set('sort', sorters[0].field);
    params.set('order', sorters[0].order);
  }
  for (const [name, value] of narrowing(filters)) params.set(name, value);
  return `${resource}?${params.toString()}`;
}

/** The filters as the contract writes them: `q=text` and `kind=scan,patch`. */
export function narrowing(filters: GetListParams['filters']): [string, string][] {
  const out: [string, string][] = [];
  for (const filter of filters ?? []) {
    if (!('field' in filter)) throw new Error('The list contract has no "or" and no "and".');
    if (filter.field === SEARCH && filter.operator === 'contains') {
      if (filter.value) out.push([SEARCH, String(filter.value)]);
    } else if (filter.operator === 'in' && Array.isArray(filter.value)) {
      if (filter.value.length) out.push([filter.field, joinValues(filter.value.map(String))]);
    } else {
      throw new Error(`The list contract has no "${filter.operator}" filter.`);
    }
  }
  return out;
}

const none = (): never => {
  throw new Error('The console server has no such call.');
};

export function dataProvider(door: Door): DataProvider {
  return {
    getApiUrl: () => door.base,
    // The answer keeps `rev` and `asOf` beside `data` and `total`.
    getList: (params) => door.get(listPath(params)),
    custom: async ({ url, method, payload, query, filters, meta }) => {
      const params = new URLSearchParams(query as Record<string, string> | undefined);
      for (const [name, value] of narrowing(filters)) params.set(name, value);
      const path = params.size ? `${url}?${params.toString()}` : url;
      if (method === 'get') return { data: await door.get(path) };
      if (method === 'post') return { data: await door.post(path, payload, meta?.key as string | undefined) };
      return none();
    },
    // A module changes something through a command (a POST with `custom`), never through these.
    getOne: none,
    create: none,
    update: none,
    deleteOne: none,
  };
}

/** `meta` gives the newest answer of /v1/meta for the person who asks now. */
export function accessControl(meta: () => Promise<Meta>): AccessControlProvider {
  return {
    can: async ({ action }) =>
      allowed(await meta(), action) ? { can: true } : { can: false, reason: 'Your role may not do this.' },
  };
}
