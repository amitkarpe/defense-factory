// The Automation pages (docs/foundation/M2.md, slice 1): each fix type and its earned record, and the fleet
// settings. The server makes the rows and their words from the lab's log.
// M3 slice 5 (MOCK): "Ask to promote" on a fix type, and Requests, where a second person decides.
import type { FixState, FixTypeRow, FleetRow, PromoteRow } from '../../../../contract/automation.ts';
import type { ListPage, PageModule, SelectionBody } from '../../kernel/module.ts';
import { AutomationIcon, CheckIcon, FleetIcon, time, WaitsIcon, type Tone } from '../../kernel/ui/index.ts';

/** The ids of a selection. A command names its rows one by one, so "all that match" is refused here. */
const idsOf = (selection: SelectionBody): string[] => {
  if (!('ids' in selection)) throw new Error('Pick the rows one by one.');
  return selection.ids;
};

const TONES: Record<FixState, Tone> = { promoted: 'ok', ready: 'info', earning: 'plain', never: 'plain' };

const types: ListPage<FixTypeRow> = {
  kind: 'list',
  path: '/automation',
  title: 'Automation',
  icon: AutomationIcon,
  source: '/v1/automation/types',
  noun: ['fix type', 'fix types'],
  id: (t) => t.id,
  columns: [
    { id: 'name', title: 'Fix type', width: 'wide', value: (t) => t.name, opens: true, sort: 'name' },
    {
      id: 'state',
      title: 'State',
      width: 'medium',
      value: (t) => t.stateText,
      kind: 'badge',
      tone: (t) => TONES[t.state],
    },
    { id: 'record', title: 'Record', width: 'fill', value: (t) => t.record },
    { id: 'streak', title: 'In a row', width: 'narrow', value: (t) => String(t.streak), sort: 'streak' },
  ],
  defaultSort: { sort: 'order', order: 'asc' },
  filters: [{ id: 'state', title: 'State' }],
  detail: (t) => ({
    title: t.name,
    about: t.what,
    fields: [
      { label: 'State', value: t.stateText },
      { label: 'Record', value: t.record },
      { label: 'All time', value: t.allTime },
      { label: 'Scanner timing', value: t.timing },
      ...(t.promoted ? [{ label: 'Promoted', value: t.promoted }] : []),
      ...(t.demoted ? [{ label: 'Demoted', value: t.demoted }] : []),
      { label: 'Terms', value: t.never || t.terms },
    ],
  }),
  actions: [
    {
      id: 'promote',
      title: 'Ask to promote',
      icon: AutomationIcon,
      action: 'automation.promote',
      run: async (selection, kit) => {
        const ids = idsOf(selection);
        for (const type of ids) await kit.post('/v1/automation/commands/promote', { input: { type } });
        return `Asked. A second person decides, in Requests.`;
      },
    },
  ],
  empty: { title: 'No fix type', text: 'The fix types show here.' },
};

const fleet: ListPage<FleetRow> = {
  kind: 'list',
  path: '/fleet',
  title: 'Fleet',
  icon: FleetIcon,
  source: '/v1/automation/fleet',
  noun: ['setting', 'settings'],
  id: (f) => f.id,
  columns: [
    { id: 'setting', title: 'Setting', width: 'medium', value: (f) => f.setting, opens: true },
    { id: 'value', title: 'Now', width: 'fill', value: (f) => f.value },
    { id: 'who', title: 'Set by', width: 'medium', value: (f) => f.who },
    { id: 'at', title: 'When', width: 'medium', value: (f) => f.at, kind: 'time' },
  ],
  defaultSort: { sort: 'order', order: 'asc' },
  filters: [],
  detail: (f) => ({
    title: f.setting,
    about: f.value,
    fields: [{ label: 'Set by', value: f.who }, ...(f.at ? [{ label: 'When', value: time(f.at) }] : [])],
  }),
  actions: [],
  empty: { title: 'No setting', text: 'The fleet settings show here.' },
};

const REQUEST_TONES: Record<string, Tone> = {
  asked: 'warn',
  done: 'ok',
  failed: 'danger',
  unknown: 'danger',
};

const requests: ListPage<PromoteRow> = {
  kind: 'list',
  path: '/requests',
  title: 'Requests',
  icon: WaitsIcon,
  source: '/v1/automation/requests',
  noun: ['request', 'requests'],
  id: (r) => r.id,
  columns: [
    { id: 'name', title: 'Promote', width: 'wide', value: (r) => r.name, opens: true, sort: 'name' },
    {
      id: 'state',
      title: 'State',
      width: 'medium',
      value: (r) => r.stateText,
      kind: 'badge',
      tone: (r) => REQUEST_TONES[r.state] ?? 'plain',
    },
    { id: 'asked', title: 'Asked by', width: 'medium', value: (r) => r.askedBy },
    { id: 'decided', title: 'Decided by', width: 'medium', value: (r) => r.decidedBy || '—' },
    { id: 'at', title: 'Asked', width: 'medium', value: (r) => r.askedAt, kind: 'time', sort: 'askedAt' },
  ],
  defaultSort: { sort: 'askedAt', order: 'desc' },
  filters: [{ id: 'state', title: 'State' }],
  detail: (r) => ({
    title: `Promote: ${r.name}`,
    about: r.stateText,
    fields: [
      { label: 'Asked by', value: r.askedBy },
      { label: 'Asked', value: time(r.askedAt) },
      { label: 'Decided by', value: r.decidedBy || 'Nobody yet. A manager who did not ask decides.' },
    ],
  }),
  actions: [
    {
      id: 'approve',
      title: 'Approve',
      icon: CheckIcon,
      action: 'automation.decide',
      run: async (selection, kit) => {
        const ids = idsOf(selection);
        for (const command of ids) await kit.post('/v1/automation/approvals/promote', { command });
        return ids.length === 1 ? 'Approved. The fix type is promoted.' : `Approved ${ids.length} requests.`;
      },
    },
  ],
  empty: { title: 'No request', text: 'Ask to promote a fix type on the Automation page.' },
};

export const automationPages: PageModule = { id: 'automation', pages: [types, fleet, requests] };
