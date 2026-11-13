// The fixed changes of the Operations cards (docs/foundation/M5.md). In LIVE each one posts its one bridge route
// (the kernel's own provider, with the deciding person's session); in MOCK it runs the old card's sample.
// A change has the second look. A check only reads, so the person who asks runs it (decision 2).
import type { OperationRow } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { RequestView } from '../../kernel/journal.ts';
import type { OperationCommand, Provider } from '../../kernel/module.ts';

const fields = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
const text = (raw: unknown, max: number): string =>
  typeof raw === 'string' && raw.length <= max ? raw.trim() : '';

export const DECIDE = 'operations.decide';

export const patchScan: OperationCommand<Record<string, never>> = {
  kind: 'operation',
  action: 'operations.patch-scan',
  approve: DECIDE,
  modes: ['MOCK', 'LIVE'],
  readOnly: true,
  operation: 'patch-scan',
  input: () => ({}),
  target: () => 'patching:scan',
};

export interface InstallInput {
  /** The list of missing patches that the person saw. The bridge refuses when it changed since. */
  set: string;
  restart: boolean;
}
// No window override here: the bridge refuses a restart outside the window, and the page shows its words. A reason
// to override must come from the approving manager, never from the person who asks (#264); see docs/FUTURE.md, row 40.
export const patchInstall: OperationCommand<InstallInput> = {
  kind: 'operation',
  action: 'operations.patch-install',
  approve: DECIDE,
  modes: ['MOCK', 'LIVE'],
  operation: 'patch-install',
  input: (raw) => {
    const f = fields(raw);
    const set = text(f.set, 20_000);
    if (!set) throw new Refusal(400, 'Name the list of patches that you saw.');
    if (typeof f.restart !== 'boolean') throw new Refusal(400, 'Say whether the servers restart.');
    return { set, restart: f.restart };
  },
  target: (input) => (input.restart ? 'patching:install and restart' : 'patching:install'),
};

export const COMMANDS = [patchScan, patchInstall];

/** MOCK: the old card's sample does the work, in this process only. */
export const OPERATIONS_MOCK: Provider = {
  'patch-scan': { apply: () => Promise.resolve(sampleOps.patchScan()) },
  'patch-install': {
    apply: (input) => {
      const i = input as InstallInput;
      return Promise.resolve(sampleOps.patchInstall(i.set, i.restart));
    },
  },
};

const NAMES: Record<string, string> = {
  'operations.patch-scan': 'Scan for missing patches',
  'operations.patch-install': 'Install the missing patches',
};
const STATES: Record<string, string> = {
  asked: 'Waits for a second person',
  approved: 'Approved',
  started: 'Starting',
  done: 'Started on the bridge',
  failed: 'Did not start',
  unknown: 'Result not known',
};
/** The job a change started, or the words of its refusal. */
const outcome = (r: RequestView): Pick<OperationRow, 'jobId' | 'said'> => {
  const result = r.result as { jobId?: unknown; error?: unknown } | null;
  return {
    ...(typeof result?.jobId === 'string' ? { jobId: result.jobId } : {}),
    ...(typeof result?.error === 'string' ? { said: result.error } : {}),
  };
};
export const operationRows = (action: string, requests: RequestView[]): OperationRow[] =>
  requests.map((r) => ({
    // The command's name and its journal id: the page's Approve needs both (`patch-install.<id>`).
    id: `${action.slice('operations.'.length)}.${r.id}`,
    command: r.id,
    action,
    name: NAMES[action] ?? action,
    target: r.target,
    askedBy: r.askedBy,
    askedAt: r.askedAt,
    state: r.state,
    stateText: STATES[r.state] ?? r.state,
    decidedBy: r.decidedBy ?? '',
    ...outcome(r),
  }));
