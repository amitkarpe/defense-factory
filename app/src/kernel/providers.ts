// Refine, kept thin: it gets the data, knows the resources and asks "may this role do that". Nothing else.
import type { AccessControlProvider, AuthProvider, CrudFilters, DataProvider, NotificationProvider } from '@refinedev/core';
import { toast } from 'sonner';
import { actingPerson, api, API } from './api.ts';
import type { Person, Role } from './types.ts';

export const dataProvider: DataProvider = {
  getApiUrl: () => API,
  getList: async ({ resource, pagination, filters, sorters }) => {
    const q = new URLSearchParams();
    if (pagination?.mode !== 'off') {
      const size = pagination?.pageSize ?? 100;
      q.set('limit', String(size)); q.set('offset', String(((pagination?.currentPage ?? 1) - 1) * size));
    }
    for (const f of filters ?? []) if ('field' in f && f.value !== undefined && f.value !== '') q.set(f.field, Array.isArray(f.value) ? f.value.join(',') : String(f.value));
    if (sorters?.[0]) { q.set('sort', sorters[0].field); q.set('order', sorters[0].order); }
    return api(`/${resource}?${q}`);
  },
  getOne: async ({ resource, id }) => ({ data: await api(`/${resource}/${id}`) }),
  create: async ({ resource, variables }) => ({ data: await api(`/${resource}`, { method: 'POST', body: JSON.stringify(variables) }) }),
  deleteOne: async ({ resource, id }) => ({ data: await api(`/${resource}/${id}`, { method: 'DELETE' }) }),
  update: async () => { throw new Error('Findings change only through an approved request'); },
  custom: async ({ url, method, payload }) => ({ data: await api(url, { method: method.toUpperCase(), body: payload ? JSON.stringify(payload) : undefined }) }),
};

/** The grid's URL query ("severity=critical,high&q=web") as Refine filters, so it is part of every cache key. */
export function toFilters(query: Record<string, string>): CrudFilters {
  return Object.entries(query).filter(([, value]) => value !== '').map(([field, value]) => ({ field, operator: 'eq' as const, value }));
}

export const authProvider = (me: Person): AuthProvider => ({
  login: async () => ({ success: true }),
  logout: async () => ({ success: true }),
  check: async () => ({ authenticated: true }),
  onError: async () => ({}),
  getIdentity: async () => me,
  getPermissions: async () => me.role,
});

const WHY: Record<string, string> = {
  'requests.create': 'Only an ops engineer can request a fix.',
  'requests.decide': 'Only a manager can approve or reject.',
  'views.save': 'A viewer cannot save a view.',
};
/** The server's own policy table, read from /api/meta. It only hides and disables; the server still refuses. */
export const accessControl = (policy: Record<string, Role[]>, people: Person[]): AccessControlProvider => ({
  can: async ({ resource, action }) => {
    // The role is read when the question is asked, so a switch of person can never get the old person's answer.
    const role = people.find(p => p.name === actingPerson())?.role ?? 'viewer';
    const roles = policy[`${resource}.${action}`];
    return !roles || roles.includes(role) ? { can: true } : { can: false, reason: WHY[`${resource}.${action}`] ?? 'Your role cannot do this.' };
  },
  options: { buttons: { enableAccessControl: true, hideIfUnauthorized: false } },
});

export const notifications: NotificationProvider = {
  open: ({ message, description, type, key }) => { (type === 'error' ? toast.error : type === 'success' ? toast.success : toast)(message, { description, id: key }); },
  close: key => { toast.dismiss(key); },
};
