// The Automation pages (docs/foundation/M2.md, slice 1): each fix type and its earned record, and the fleet
// settings. The server makes the rows and their words from the lab's log; these pages only read.
import type { FixState, FixTypeRow, FleetRow } from '../../../../contract/automation.ts';
import type { ListPage, PageModule } from '../../kernel/module.ts';
import { AutomationIcon, FleetIcon, time, type Tone } from '../../kernel/ui/index.ts';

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
  actions: [],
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

export const automationPages: PageModule = { id: 'automation', pages: [types, fleet] };
