// The Operations pages (docs/foundation/M4.md): the old Operations cards, under "Operations".
// M5: their fixed commands as buttons, and Approvals, where a manager who did not ask decides a change.
import type {
  Containers,
  Costs,
  Functions,
  Images,
  OperationRow,
  Patching,
  Rules,
} from '../../../../contract/operations.ts';
import type { ActionKit, ListPage, PageModule, SelectionBody } from '../../kernel/module.ts';
import {
  CheckIcon,
  ContainerIcon,
  CostIcon,
  DeclinedIcon,
  FixIcon,
  FunctionIcon,
  ImageIcon,
  PatchIcon,
  RulesIcon,
  say,
  time,
  WaitsIcon,
  type Tone,
} from '../../kernel/ui/index.ts';
import { cardView } from './Card.tsx';
import { confirmed, type Answered } from './facts.ts';
import { containersCommands, containersFacts } from './containers.ts';
import { costsCommands, costsFacts } from './costs.ts';
import { functionsCommands, functionsFacts } from './functions.ts';
import { imagesCommands, imagesFacts } from './images.ts';
import { patchingCommands, patchingFacts } from './patching.ts';
import { rulesCommands, rulesFacts } from './rules.ts';

const TONES: Record<string, Tone> = { asked: 'warn', done: 'ok', failed: 'danger', unknown: 'danger' };
/** The one request of a selection: its command's name and its journal id (`patch-install.<id>`). */
const requestOf = (selection: SelectionBody): { name: string; command: string } => {
  if (!('ids' in selection) || selection.ids.length !== 1) throw new Error('Pick one request.');
  const id = selection.ids[0];
  const dot = id.indexOf('.');
  return { name: id.slice(0, dot), command: id.slice(dot + 1) };
};

/** The critical fix that waits behind one approved request (and its window reason), or a refusal in plain words. */
const waiting = async (
  selection: SelectionBody,
  kit: ActionKit,
): Promise<{ pendingId: string; windowReason?: string }> => {
  const { name, command } = requestOf(selection);
  const row = await kit.get<OperationRow>(
    `/v1/operations/requests/${encodeURIComponent(`${name}.${command}`)}`,
  );
  if (!row.pendingId) throw new Error('This request has no critical fix that waits for a second approval.');
  return { pendingId: row.pendingId, ...(row.windowReason ? { windowReason: row.windowReason } : {}) };
};

const RUN_EVERY_MS = 2_000;
const RUN_READS = 900; // 30 minutes
/** A fix run of a notice (Codex P1 on #270): read it until it ends, and say how it ended. */
async function followRun(kit: ActionKit, runId: string): Promise<string> {
  say('Approved. The fix runs; this page follows it to its end.', 'ok');
  for (let i = 0; i < RUN_READS; i++) {
    const run = await kit.get<{ state: string; results?: { status: string }[]; error?: unknown }>(
      `/v1/operations/runs/${encodeURIComponent(runId)}`,
    );
    if (run.state !== 'running') {
      if (typeof run.error === 'string' && run.error)
        throw new Error(`The fix did not complete: ${run.error}`);
      const results = run.results ?? [];
      const fixed = results.filter((r) => r.status === 'fixed').length;
      if (fixed < results.length)
        throw new Error(
          `The fix ended: ${fixed} of ${results.length} servers fixed. A person looks at the rest.`,
        );
      return `The fix ran: ${fixed} of ${results.length} servers fixed.`;
    }
    await new Promise((r) => setTimeout(r, RUN_EVERY_MS));
  }
  throw new Error('The fix still runs after 30 minutes. The bridge keeps following it.');
}

const approvals: ListPage<OperationRow> = {
  kind: 'list',
  path: '/approvals',
  title: 'Approvals',
  icon: WaitsIcon,
  group: 'operations',
  source: '/v1/operations/requests',
  noun: ['request', 'requests'],
  id: (r) => r.id,
  columns: [
    { id: 'name', title: 'Change', width: 'wide', value: (r) => r.name, opens: true, sort: 'name' },
    {
      id: 'state',
      title: 'State',
      width: 'medium',
      value: (r) => r.stateText,
      kind: 'badge',
      tone: (r) => TONES[r.state] ?? 'plain',
    },
    { id: 'asked', title: 'Asked by', width: 'medium', value: (r) => r.askedBy },
    { id: 'decided', title: 'Decided by', width: 'medium', value: (r) => r.decidedBy || '—' },
    { id: 'at', title: 'Asked', width: 'medium', value: (r) => r.askedAt, kind: 'time', sort: 'askedAt' },
  ],
  defaultSort: { sort: 'askedAt', order: 'desc' },
  filters: [{ id: 'state', title: 'State' }],
  detail: (r) => ({
    title: r.name,
    about: r.said ?? r.stateText,
    fields: [
      { label: 'What', value: r.target },
      { label: 'Asked by', value: r.askedBy },
      { label: 'Asked', value: time(r.askedAt) },
      { label: 'Decided by', value: r.decidedBy || 'Nobody yet. A manager who did not ask decides.' },
      ...(r.jobId ? [{ label: 'Job on the bridge', value: r.jobId }] : []),
    ],
  }),
  actions: [
    {
      id: 'approve',
      title: 'Approve',
      icon: CheckIcon,
      action: 'operations.decide',
      one: true,
      run: async (selection, kit) => {
        const { name, command } = requestOf(selection);
        const answer = await kit.post<Answered>(`/v1/operations/approvals/${name}`, { command });
        // A critical fix (slice 5): this approval is the first one. Nothing runs until a second manager approves.
        if (answer.command.state === 'done' && typeof answer.command.result?.pendingId === 'string')
          return 'Approved. A critical fix: nothing runs until a second manager approves. Ask for it here.';
        const said = confirmed(answer, 'Approved. The work started; its page follows it.');
        const runId = answer.command.result?.runId;
        return typeof runId === 'string' ? followRun(kit, runId) : said;
      },
    },
    {
      id: 'second',
      title: 'Ask for the second approval',
      icon: FixIcon,
      action: 'operations.fix-second',
      one: true,
      run: async (selection, kit) => {
        const answer = await kit.post<Answered>('/v1/operations/commands/fix-second', {
          input: await waiting(selection, kit),
        });
        return confirmed(
          answer,
          'Asked. A manager who did not approve it first decides, in this list.',
          'asked',
        );
      },
    },
    {
      id: 'decline-critical',
      title: 'Ask to decline it',
      icon: DeclinedIcon,
      action: 'operations.fix-decline-second',
      one: true,
      run: async (selection, kit) => {
        const { pendingId } = await waiting(selection, kit);
        const answer = await kit.post<Answered>('/v1/operations/commands/fix-decline-second', {
          input: { pendingId, reason: 'Declined in Approvals' },
        });
        return confirmed(answer, 'Asked. A manager decides, in this list. Nothing runs.', 'asked');
      },
    },
  ],
  empty: { title: 'No request', text: 'A change asked for on an Operations page waits here for a manager.' },
};

export const operationsPages: PageModule = {
  id: 'operations',
  pages: [
    {
      kind: 'view',
      path: '/patching',
      title: 'Patching',
      icon: PatchIcon,
      group: 'operations',
      View: cardView<Patching>('patching', 'Patching', (a) => patchingFacts(a), {
        commands: patchingCommands,
        job: (a) => a.job?.id,
      }),
    },
    {
      kind: 'view',
      path: '/images',
      title: 'Images',
      icon: ImageIcon,
      group: 'operations',
      View: cardView<Images>('images', 'Images', (a) => imagesFacts(a), {
        commands: imagesCommands,
        job: (a) => a.job?.id,
      }),
    },
    {
      kind: 'view',
      path: '/rules',
      title: 'Rules',
      icon: RulesIcon,
      group: 'operations',
      View: cardView<Rules>('rules', 'Rules', (a) => rulesFacts(a), {
        commands: rulesCommands,
        job: (a) => a.job?.id,
      }),
    },
    {
      kind: 'view',
      path: '/containers',
      title: 'Containers',
      icon: ContainerIcon,
      group: 'operations',
      View: cardView<Containers>('containers', 'Containers', (a) => containersFacts(a), {
        commands: containersCommands,
        job: (a) => a.job?.id,
      }),
    },
    {
      kind: 'view',
      path: '/functions',
      title: 'Functions',
      icon: FunctionIcon,
      group: 'operations',
      View: cardView<Functions>('functions', 'Functions', (a) => functionsFacts(a), {
        commands: functionsCommands,
        job: (a) => a.job?.id,
      }),
    },
    {
      kind: 'view',
      path: '/costs',
      title: 'Costs',
      icon: CostIcon,
      group: 'operations',
      View: cardView<Costs>('costs', 'Costs', (a) => costsFacts(a), {
        commands: costsCommands,
        job: (a) => a.job?.id,
      }),
    },
    approvals,
  ],
};
