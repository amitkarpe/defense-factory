// The Operations pages (docs/foundation/M4.md): the old Operations cards, under "Operations".
// M5: their fixed commands as buttons, and Approvals, where a manager who did not ask decides a change.
import type { Deferral } from '../../../../contract/deferrals.ts';
import type { RowOwner } from '../../../../contract/owners.ts';
import type { Decided } from '../../../../contract/decided.ts';
import type {
  Containers,
  Costs,
  Functions,
  Images,
  OperationRow,
  Patching,
  Rules,
} from '../../../../contract/operations.ts';
import { restartGate } from '../../../../../app/src/core/fleet.ts';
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
import { approved, confirmed, doneWords, runVerdict, type Answered, type RunAnswer } from './facts.ts';
import { containersCommands, containersFacts } from './containers.ts';
import { costsCommands, costsFacts } from './costs.ts';
import { functionsCommands, functionsFacts } from './functions.ts';
import { imagesCommands, imagesFacts } from './images.ts';
import { patchingCommands, patchingFacts } from './patching.ts';
import { rulesCommands, rulesFacts } from './rules.ts';

/** Where the result of a request that was handed to the bridge shows (Goal N, #577): the row itself stays "Started on the
 * bridge", so the page says where to look. */
const WHERE: Record<string, string> = {
  'operations.patch-install': 'Follow it on the Patching page. The result is also in Audit.',
  'operations.patch-scan': 'Follow it on the Patching page. The result is also in Audit.',
  'operations.rule-fix': 'Follow it on the Rules page. The result is also in Audit.',
  'operations.rule-check': 'Follow it on the Rules page. The result is also in Audit.',
};
const whereIs = (r: OperationRow): string =>
  r.state === 'done' ? (WHERE[r.action] ?? 'The result is in Audit.') : '';

const TONES: Record<string, Tone> = {
  asked: 'warn',
  done: 'ok',
  failed: 'danger',
  unknown: 'danger',
  declined: 'warn',
};
/** The restart gate's words for an approval (Goal 42, slice 4.4: ADR 0010). Empty unless the request itself says it
 * restarts a server and the saved window is closed now. A notice fix has no `restart`: the old action stays. */
const windowGate = (row: OperationRow): string =>
  row.restart === true ? restartGate(row.window ?? null, true, new Date()) : '';
/** A notice fix may restart, and the console cannot tell from the request: its approvals keep the old reason action. */
const restartUnknown = (row: OperationRow): boolean => row.restart === undefined;
/** The one request of a selection: its command's name and its journal id (`patch-install.<id>`). */
const requestOf = (selection: SelectionBody): { name: string; command: string } => {
  if (!('ids' in selection) || selection.ids.length !== 1)
    throw new Error('Tick the box on the row of one request (not the box at the top of the list).');
  const id = selection.ids[0];
  const dot = id.indexOf('.');
  return { name: id.slice(0, dot), command: id.slice(dot + 1) };
};

/** The critical fix that waits behind one approved request (and its window reason), or a refusal in plain words. */
const waiting = async (selection: SelectionBody, kit: ActionKit): Promise<string> => {
  const { name, command } = requestOf(selection);
  const row = await kit.get<OperationRow>(
    `/v1/operations/requests/${encodeURIComponent(`${name}.${command}`)}`,
  );
  if (!row.pendingId) throw new Error('This request has no critical fix that waits for a second approval.');
  return row.pendingId;
};

const RUN_EVERY_MS = 2_000;
const RUN_READS = 900; // 30 minutes
/** A fix run of a notice (PR #270): read it until it ends, and say how it ended (`runVerdict`). The bridge goes on by
 * itself; when the page goes away (`signal`), the page stops following and says nothing more. */
async function followRun(kit: ActionKit, runId: string, signal?: AbortSignal): Promise<string> {
  say('Approved. The fix runs; this page follows it to its end.', 'ok');
  for (let i = 0; i < RUN_READS; i++) {
    if (signal?.aborted) return '';
    const run = await kit.get<RunAnswer>(`/v1/operations/runs/${encodeURIComponent(runId)}`);
    if (signal?.aborted) return '';
    if (run.state !== 'running') return runVerdict(run);
    await new Promise((r) => setTimeout(r, RUN_EVERY_MS));
  }
  throw new Error('The fix still runs after 30 minutes. The bridge keeps following it.');
}

/** Approve, with or without the manager's own reason to restart outside the maintenance window (#264). */
async function approve(selection: SelectionBody, kit: ActionKit, windowReason?: string): Promise<string> {
  const { name, command } = requestOf(selection);
  // Taken before the call: a page left during it never starts to follow.
  const signal = kit.signal;
  const answer = await kit.post<Answered>(`/v1/operations/approvals/${name}`, {
    command,
    ...(windowReason ? { decision: { windowReason } } : {}),
  });
  const end = approved(answer);
  if (end.kind === 'waits')
    return 'Approved. A critical fix: nothing runs until a second manager approves. Ask for it here.';
  if (end.kind === 'run') return signal?.aborted ? '' : followRun(kit, end.runId, signal);
  if (end.kind === 'job') return 'Approved. The work started; its page follows it.';
  return doneWords(name);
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
    { id: 'name', title: 'Change', width: 'medium', value: (r) => r.name, opens: true, sort: 'name' },
    {
      id: 'state',
      title: 'State',
      width: 'medium',
      value: (r) => r.stateText,
      kind: 'badge',
      tone: (r) => TONES[r.state] ?? 'plain',
    },
    // Why a request did not run, in the bridge's own words (or "a newer request already does this").
    {
      id: 'why',
      title: 'Why',
      width: 'fill',
      value: (r) => (r.state === 'failed' || r.state === 'asked' ? (r.said ?? '') : whereIs(r)),
    },
    { id: 'asked', title: 'Asked by', width: 'medium', value: (r) => r.askedBy },
    { id: 'decided', title: 'Decided by', width: 'medium', value: (r) => r.decidedBy || '—' },
    { id: 'at', title: 'Asked', width: 'medium', value: (r) => r.askedAt, kind: 'time', sort: 'askedAt' },
  ],
  defaultSort: { sort: 'askedAt', order: 'desc' },
  filters: [{ id: 'state', title: 'State' }],
  detail: (r) => {
    const gate = windowGate(r);
    return {
      title: r.name,
      about: r.said ?? ([r.stateText, whereIs(r)].filter(Boolean).join('. ') || r.stateText),
      fields: [
        ...(gate ? [{ label: 'Restart window', value: gate }] : []),
        { label: 'What', value: r.target },
        { label: 'Asked by', value: r.askedBy },
        { label: 'Asked', value: time(r.askedAt) },
        { label: 'Decided by', value: r.decidedBy || 'Nobody yet. A manager who did not ask decides.' },
        ...(r.jobId ? [{ label: 'Job on the bridge', value: r.jobId }] : []),
      ],
    };
  },
  actions: [
    {
      id: 'approve',
      title: 'Approve',
      icon: CheckIcon,
      action: 'operations.decide',
      one: true,
      // A restart outside the window is approved with a reason instead (slice 4.4).
      shown: (r) => !windowGate(r),
      run: (selection, kit) => approve(selection, kit),
    },
    {
      // A restart fix outside the window (Goal 42, slice 4.4: ADR 0010): the manager sees the window words on the
      // approval, and writes the reason here. Empty stays off, and the server keeps the 200-character limit.
      id: 'approve-window',
      title: 'Approve',
      icon: CheckIcon,
      action: 'operations.decide',
      one: true,
      shown: (r) => !!windowGate(r),
      ask: {
        label: 'Reason to start now',
        about:
          'This fix restarts a server outside the restart window. Your reason starts it; it is never the asker’s.',
        note: 'Write the reason: Approve is off until you do.',
      },
      run: (selection, kit, answer) => approve(selection, kit, answer),
    },
    {
      // A notice fix may restart a server, and the console cannot tell from the request alone. Its approvals keep
      // the old action for every one (#264, FUTURE row 40). The approving manager writes the reason, at each approval.
      id: 'approve-outside',
      title: 'Approve outside the window',
      tip: 'Only if this fix restarts a server and the restart window is closed. You write your own reason. For everything else, use Approve.',
      icon: CheckIcon,
      action: 'operations.decide',
      one: true,
      shown: restartUnknown,
      ask: {
        label: 'Your reason to restart outside the maintenance window',
        about:
          'Only for a fix that restarts a server outside its window. The reason is yours: the bridge records it with your approval.',
      },
      run: (selection, kit, answer) => approve(selection, kit, answer),
    },
    {
      id: 'second',
      title: 'Ask for the second approval',
      icon: FixIcon,
      action: 'operations.fix-second',
      one: true,
      // The same rule as the row: a request with no waiting critical fix (none, or one already started) offers no ask.
      shown: (row) => !!row.pendingId,
      run: async (selection, kit) => {
        const answer = await kit.post<Answered>('/v1/operations/commands/fix-second', {
          input: { pendingId: await waiting(selection, kit) },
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
        const pendingId = await waiting(selection, kit);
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
      View: cardView<Patching>(
        'patching',
        'Patching',
        (a, x) => {
          const [deferrals, owners, decided] = (x ?? []) as [
            { data?: Deferral[] }?,
            { data?: RowOwner[] }?,
            { data?: Decided[] }?,
          ];
          return patchingFacts(a, new Date(), deferrals, owners, decided);
        },
        {
          commands: patchingCommands,
          also: ['/v1/deferrals/items', '/v1/owners/items', '/v1/audit/decided'],
          job: (a) => a.job?.id,
        },
      ),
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
        ask: 'operations.rule-fix',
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
