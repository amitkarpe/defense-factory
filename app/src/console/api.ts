// Goal 40 prototype A: how the console screens talk to the Estate server, and how they write dates and numbers.
import type { CrudFilters, DataProvider } from '@refinedev/core';
import { estateURL } from '../estate/provider.ts';

export const API = estateURL + '/api';
const KEY = 'defense-factory.console.person';
let person = (() => { try { return localStorage.getItem(KEY) ?? 'Asha Rao'; } catch { return 'Asha Rao'; } })();
export const actingPerson = () => person;
export function setActingPerson(name: string) { person = name; try { localStorage.setItem(KEY, name); } catch { /* kept until reload */ } }

/** One fetch for every console call. The server's own words are what the person sees. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try { response = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', 'x-df-person': person, ...init.headers } }); }
  catch { throw new Error('The Estate server does not answer. Start it, then retry.'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? 'The server could not answer');
  return body as T;
}
export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

/** The Refine data provider of the console. Findings change only through an approved request. */
export const consoleProvider: DataProvider = {
  getApiUrl: () => API,
  getList: async ({ resource, pagination, filters, sorters }) => {
    const q = new URLSearchParams();
    if (pagination?.mode !== 'off') { const size = pagination?.pageSize ?? 100; q.set('limit', String(size)); q.set('offset', String(((pagination?.currentPage ?? 1) - 1) * size)); }
    for (const f of filters ?? []) if ('field' in f && f.value !== undefined && f.value !== '') q.set(f.field, String(f.value));
    if (sorters?.[0]) { q.set('sort', sorters[0].field); q.set('order', sorters[0].order); }
    return api(`/${resource}?${q}`);
  },
  getOne: async ({ resource, id }) => ({ data: await api(`/${resource}/${id}`) }),
  custom: async ({ url }) => ({ data: await api(url) }) as never,
  create: async () => { throw new Error('Use a request'); }, update: async () => { throw new Error('Use a request'); }, deleteOne: async () => { throw new Error('Use a request'); },
};
export const toFilters = (query: Record<string, string>): CrudFilters => Object.entries(query).filter(([, v]) => v !== '').map(([field, value]) => ({ field, operator: 'eq' as const, value }));

export type Role = 'ops' | 'manager' | 'viewer';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'open' | 'requested' | 'fixed' | 'accepted';
export interface Person { name: string; role: Role }
export interface Meta { mode: string; now: string; people: Person[]; actor: Person; policy: Record<string, Role[]>; modules: { id: string; label: string }[] }
export interface Finding {
  [key: string]: unknown; id: string; module: string; rule: string; title: string; severity: Severity; status: Status; first_seen: string; due_at: string; fixed_at: string | null;
  revision: number; resource: string; type: string; region: string; owner: string; account: string; env: string;
}
export const ROLE: Record<Role, string> = { ops: 'Ops engineer', manager: 'Manager', viewer: 'Viewer' };

const DAY = 86_400_000;
const sgt = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const sgtDay = new Intl.DateTimeFormat('en-SG', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short' });
export const num = (n: number) => n.toLocaleString('en-SG');
export const whenSgt = (iso: string) => `${sgt.format(new Date(iso))} SGT`;
export const day = (iso: string) => sgtDay.format(new Date(iso));
export const plural = (n: number, one: string, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function due(dueAt: string, now: string) {
  const days = Math.floor((Date.parse(dueAt) - Date.parse(now)) / DAY);
  if (days < 0) return { text: `${plural(-days, 'day')} late`, late: true, soon: false };
  return { text: days === 0 ? 'due today' : `due in ${plural(days, 'day')}`, late: false, soon: days <= 7 };
}
export function ago(iso: string, now: string) {
  const ms = Math.max(0, Date.parse(now) - Date.parse(iso));
  return ms < 3_600_000 ? 'just now' : ms < DAY ? `${plural(Math.floor(ms / 3_600_000), 'hour')} ago` : `${plural(Math.floor(ms / DAY), 'day')} ago`;
}
