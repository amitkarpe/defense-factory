// The Automation pages (docs/foundation/M2.md, slice 1): each fix type and its earned record, and the fleet
// settings. The server makes the rows and their words from the lab's log.
// "Ask to promote" and "Ask to stop" on a fix type, "Ask to change" on Fleet, and Requests, where a second person
// decides (M3 slice 5; LIVE in M5 slice 6: the bridge does it and writes the log line).
import type { FixState, FixTypeRow, FleetRow, PromoteRow } from '../../../../contract/automation.ts';
import { DEFAULT_LIMIT, MAX_LIMIT } from '../../../../../app/src/core/earned.ts';
import type { ListPage, PageModule, SelectionBody } from '../../kernel/module.ts';
import {
  AutomationIcon,
  CheckIcon,
  DeclinedIcon,
  FleetIcon,
  time,
  WaitsIcon,
  type Tone,
} from '../../kernel/ui/index.ts';
import { FleetTools } from './FleetTools.tsx';

/** The ids of a selection. A command names its rows one by one, so "all that match" is refused here. */
const idsOf = (selection: SelectionBody): string[] => {
  if (!('ids' in selection)) throw new Error('Pick the rows one by one.');
  return selection.ids;
};

const ASKED = 'Asked. A manager who did not ask decides, in Requests.';
const TONES: Record<FixState, Tone> = { promoted: 'ok', ready: 'info', earning: 'plain', never: 'plain' };

/** Row 42: the limit of a promotion is a whole number from 1 to the most. The server checks it again. */
const limitProblem = (text: string): string =>
  /^\d+$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= MAX_LIMIT
    ? ''
    : `The limit is 1 to ${MAX_LIMIT}.`;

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
      one: true,
      whole: {
        label: 'Servers at most',
        min: 1,
        max: MAX_LIMIT,
        start: DEFAULT_LIMIT,
        problem: limitProblem,
      },
      run: async (selection, kit, _answer, limit = DEFAULT_LIMIT) => {
        await kit.post('/v1/automation/commands/promote', {
          input: { type: idsOf(selection)[0], limit },
        });
        return ASKED;
      },
    },
    {
      id: 'demote',
      title: 'Ask to stop',
      icon: DeclinedIcon,
      action: 'automation.demote',
      one: true,
      run: async (selection, kit) => {
        await kit.post('/v1/automation/commands/demote', {
          input: { type: idsOf(selection)[0], reason: 'Stopped from the console' },
        });
        return ASKED;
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
  Tools: FleetTools,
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
    { id: 'name', title: 'Request', width: 'wide', value: (r) => r.name, opens: true, sort: 'name' },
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
    title: r.name,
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
      one: true,
      run: async (selection, kit) => {
        // The row id is "<command>.<journal id>": the command names the route, the journal id the request.
        const id = idsOf(selection)[0];
        const dot = id.indexOf('.');
        const answer = await kit.post<{ command: { state: string; result: unknown } }>(
          `/v1/automation/approvals/${id.slice(0, dot)}`,
          { command: id.slice(dot + 1) },
        );
        if (answer.command.state !== 'done') {
          const said = (answer.command.result as { error?: string } | null)?.error;
          throw new Error(said || 'It did not work.');
        }
        return 'Approved. It is done; the log has the line.';
      },
    },
  ],
  empty: { title: 'No request', text: 'Ask on the Automation or Fleet page.' },
};

export const automationPages: PageModule = { id: 'automation', pages: [types, fleet, requests] };
