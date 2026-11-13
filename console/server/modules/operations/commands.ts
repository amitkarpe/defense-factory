// The fixed changes of the Operations cards (docs/foundation/M5.md). In LIVE each one posts its one bridge route
// (the kernel's own provider, with the deciding person's session); in MOCK it runs the old card's sample.
// A change has the second look. A check only reads, so the person who asks runs it (decision 2).
import type { BridgeOperation, OperationRow } from '../../../contract/operations.ts';
import { FIX, type FixId } from '../../../../app/src/core/rules.ts';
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

/** A change of the closed list with a fixed input: the second look, then the one bridge route (or the sample). */
const change = <I>(operation: BridgeOperation, input: (raw: unknown) => I, target: (input: I) => string) =>
  ({
    kind: 'operation',
    action: `operations.${operation}`,
    approve: DECIDE,
    modes: ['MOCK', 'LIVE'],
    operation,
    input,
    target,
  }) satisfies OperationCommand<I>;
const nothing = () => ({});

// Images (slice 2): as the old card. The bridge refuses a replace when the newest image changed since the page read it.
export const imageMake = change('image-make', nothing, () => 'images:make this month’s image');
export const imageReplace = change(
  'image-replace',
  (raw) => {
    const image = text(fields(raw).image, 200);
    if (!image) throw new Refusal(400, 'Name the newest image that you saw.');
    return { image };
  },
  (input) => `images:replace servers with ${input.image}`,
);
export const imageRollback = change('image-rollback', nothing, () => 'images:roll back');
export const imageDelete = change('image-delete', nothing, () => 'images:delete old images');

/** A check of the closed read-only list: the person who asks runs it at once (decision 2). */
const check = (operation: BridgeOperation, target: string) =>
  ({ ...change(operation, nothing, () => target), readOnly: true }) satisfies OperationCommand<object>;
/** The exact list the person saw: the bridge (or the sample) refuses when it changed since. */
const seen = (raw: unknown): string => {
  const set = text(fields(raw).set, 20_000);
  if (!set) throw new Refusal(400, 'Name the list that you saw.');
  return set;
};

// Rules and Costs (slice 3): as the old cards. A fix names the fixes the person chose, from the fixed list.
export const ruleCheck = check('rule-check', 'rules:check');
export const ruleFix = change(
  'rule-fix',
  (raw) => {
    const set = seen(raw);
    const given = fields(raw).fixes;
    const fixes = Array.isArray(given) ? [...new Set(given)] : [];
    if (
      !fixes.length ||
      fixes.length > 20 ||
      !fixes.every((f) => typeof f === 'string' && Object.hasOwn(FIX, f))
    )
      throw new Refusal(400, 'Choose fixes from the fixed list.');
    return { set, fixes: fixes as FixId[] };
  },
  (input) => `rules:fix ${input.fixes.join(', ')}`,
);
export const costCheck = check('cost-check', 'costs:check');
export const costTidy = change(
  'cost-tidy',
  (raw) => ({ set: seen(raw) }),
  () => 'costs:delete this project’s leftovers',
);

// Containers and Functions (slice 4): as the old cards. The rebuild or fix covers the list the person saw.
export const containerCheck = check('container-check', 'containers:check');
export const containerRebuild = change(
  'container-rebuild',
  (raw) => ({ set: seen(raw) }),
  () => 'containers:rebuild on the newest base',
);
export const functionCheck = check('function-check', 'functions:check');
export const functionFix = change(
  'function-fix',
  (raw) => ({ set: seen(raw) }),
  () => 'functions:fix',
);

export const COMMANDS = [
  patchScan,
  patchInstall,
  imageMake,
  imageReplace,
  imageRollback,
  imageDelete,
  ruleCheck,
  ruleFix,
  costCheck,
  costTidy,
  containerCheck,
  containerRebuild,
  functionCheck,
  functionFix,
];

/** MOCK: the old card's sample does the work, in this process only. */
export const OPERATIONS_MOCK: Provider = {
  'patch-scan': { apply: () => Promise.resolve(sampleOps.patchScan()) },
  'patch-install': {
    apply: (input) => {
      const i = input as InstallInput;
      return Promise.resolve(sampleOps.patchInstall(i.set, i.restart));
    },
  },
  'image-make': { apply: () => Promise.resolve(sampleOps.imageMake()) },
  'image-replace': {
    apply: (input) => Promise.resolve(sampleOps.imageReplace((input as { image: string }).image)),
  },
  'image-rollback': { apply: () => Promise.resolve(sampleOps.imageRollback()) },
  'image-delete': { apply: () => Promise.resolve(sampleOps.imageDelete()) },
  'rule-check': { apply: () => Promise.resolve(sampleOps.ruleCheck()) },
  'rule-fix': {
    apply: (input) => {
      const i = input as { set: string; fixes: FixId[] };
      return Promise.resolve(sampleOps.ruleFix(i.set, i.fixes));
    },
  },
  // The cost check answers the card itself, at once (as the bridge does): no job to follow.
  'cost-check': { apply: () => Promise.resolve(sampleOps.costCheck()) },
  'cost-tidy': { apply: (input) => Promise.resolve(sampleOps.tidy((input as { set: string }).set)) },
  'container-check': { apply: () => Promise.resolve(sampleOps.containerCheck()) },
  'container-rebuild': {
    apply: (input) => Promise.resolve(sampleOps.containerRebuild((input as { set: string }).set)),
  },
  'function-check': { apply: () => Promise.resolve(sampleOps.functionCheck()) },
  'function-fix': {
    apply: (input) => Promise.resolve(sampleOps.functionFix((input as { set: string }).set)),
  },
};

const NAMES: Record<string, string> = {
  'operations.patch-scan': 'Scan for missing patches',
  'operations.patch-install': 'Install the missing patches',
  'operations.image-make': 'Make this month’s image',
  'operations.image-replace': 'Replace servers with the newest image',
  'operations.image-rollback': 'Roll back servers',
  'operations.image-delete': 'Delete old images',
  'operations.rule-check': 'Check the rules',
  'operations.rule-fix': 'Fix rule findings',
  'operations.cost-check': 'Check the costs',
  'operations.cost-tidy': 'Delete leftovers',
  'operations.container-check': 'Check the container images',
  'operations.container-rebuild': 'Rebuild container images',
  'operations.function-check': 'Check the functions',
  'operations.function-fix': 'Fix functions',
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
