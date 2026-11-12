export type Role = 'viewer' | 'ops' | 'manager';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Status = 'open' | 'requested' | 'fixed' | 'accepted';
export interface Person { name: string; role: Role }
export interface Meta { mode: 'MOCK' | 'LIVE'; now: string; people: Person[]; actor: Person; policy: Record<string, Role[]>; modules: { id: string; label: string }[] }
export const ROLE_LABEL: Record<Role, string> = { viewer: 'Viewer', ops: 'Ops engineer', manager: 'Manager' };
