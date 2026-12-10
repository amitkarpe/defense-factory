// The fixed changes of the Operations cards (docs/foundation/M5.md). In LIVE each one posts its one bridge route
// (the kernel's own provider, with the deciding person's session); in MOCK it runs the old card's sample.
// A change has the second look. A check only reads, so the person who asks runs it (decision 2).
import type { OperationRow } from '../../../contract/operations.ts';
import type { RestartWindow } from '../../../../app/src/core/fleet.ts';
import { FIX, type FixId } from '../../../../app/src/core/rules.ts';
import { readImport } from '../../../../app/src/core/transfer.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { Refusal } from '../../kernel/auth.ts';
import { writeProposal } from '../../kernel/proposals.ts';
import { FIX_COMMANDS, FIX_SAMPLE, windowOf } from './fixes.ts';
import { change, check, DECIDE, fields, nothing, seen, text } from './kinds.ts';
import type { RequestView } from '../../kernel/journal.ts';
import type { OperationCommand, Provider } from '../../kernel/module.ts';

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
// No window override in the ask: the bridge refuses a restart outside the window, and the page shows its words. A
// reason to override must come from the approving manager, never from the person who asks (#264): it is the
// approval's own `decision` (Goal 42, slice 4.4), posted as `windowReason`.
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
  decision: windowOf,
};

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
// Goal Y (#619): a shield is a stop-gap, never a fix. The asker names the plan the page showed and its exact words; the bridge refuses when the words
// are not the plan's own, so the approver reads the real change. The undo names the line of the shield.
const WHAT = /^[\w .,:/()+@=-]{1,400}$/;
export const shieldApply = change(
  'shield-apply',
  (raw) => {
    const f = fields(raw);
    if (typeof f.planId !== 'string' || !/^[0-9a-f-]{36}$/.test(f.planId))
      throw new Refusal(400, 'Name the look that you saw.');
    if (typeof f.what !== 'string' || !WHAT.test(f.what))
      throw new Refusal(400, 'Write the change that you saw.');
    return { planId: f.planId, what: f.what };
  },
  (input) => `shield (not a fix): ${input.what}`,
);
export const shieldUndo = change(
  'shield-undo',
  (raw) => {
    const id = fields(raw).entryId;
    if (typeof id !== 'string' || !/^[A-Za-z0-9:.-]{1,64}$/.test(id))
      throw new Refusal(400, 'Name the shield.');
    return { entryId: id };
  },
  () => 'Undo a shield',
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
// Goal E (#533): the approved proposals of the Containers card become proposed Dockerfile changes, as files in a DF-owned folder.
export const containerPropose = change(
  'container-propose',
  (raw) => ({ set: seen(raw) }),
  () => 'containers:write proposed Dockerfile changes as files',
);
export const functionCheck = check('function-check', 'functions:check');
export const functionFix = change(
  'function-fix',
  (raw) => ({ set: seen(raw) }),
  () => 'functions:fix',
);

/** The memory file of another Mac (the Audit export's format). Its lines join the log after the second look. */
export const memoryImport = change(
  'memory-import',
  (raw) => {
    const file = fields(raw).file;
    const read = readImport(file, new Set());
    if (read.problem) throw new Refusal(400, read.problem);
    return { file: file as object };
  },
  (input) => `memory:import ${(input.file as { entries: unknown[] }).entries.length} lines`,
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
  shieldApply,
  shieldUndo,
  costCheck,
  costTidy,
  containerCheck,
  containerRebuild,
  containerPropose,
  functionCheck,
  functionFix,
  ...FIX_COMMANDS,
  memoryImport,
];

/** MOCK: the old card's sample does the work, in this process only. */
export const OPERATIONS_MOCK: Provider = {
  'patch-scan': { apply: () => Promise.resolve(sampleOps.patchScan()) },
  'patch-install': {
    apply: (input, run) => {
      const i = input as InstallInput;
      const windowReason = run.decision?.windowReason as string | undefined;
      return Promise.resolve(sampleOps.patchInstall(i.set, i.restart, windowReason));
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
  // MOCK writes ONE file per proposal into the proposals folder next to the sample's own data, and nothing else.
  'container-propose': {
    apply: (input) =>
      Promise.resolve(sampleOps.containerPropose((input as { set: string }).set, writeProposal)),
  },
  'function-check': { apply: () => Promise.resolve(sampleOps.functionCheck()) },
  'function-fix': {
    apply: (input) => Promise.resolve(sampleOps.functionFix((input as { set: string }).set)),
  },
  // Goal Y (#619): sample data never touches a server or a rule.
  'shield-apply': {
    apply: () =>
      Promise.reject(new Error('Sample data: a shield changes a lab server only. Nothing changed.')),
  },
  'shield-undo': {
    apply: () =>
      Promise.reject(new Error('Sample data: an undo changes a lab server only. Nothing changed.')),
  },
  ...FIX_SAMPLE.provider,
  'memory-import': {
    apply: () =>
      Promise.reject(new Error('Sample data: a memory file joins the lab’s log only. Nothing changed.')),
  },
};

export const NAMES: Record<string, string> = {
  'operations.patch-scan': 'Scan for missing patches',
  'operations.patch-install': 'Install the missing patches',
  'operations.image-make': 'Make this month’s image',
  'operations.image-replace': 'Replace servers with the newest image',
  'operations.image-rollback': 'Roll back servers',
  'operations.image-delete': 'Delete old images',
  'operations.rule-check': 'Check the rules',
  'operations.rule-fix': 'Fix rule findings',
  'operations.shield': 'Look for a shield',
  'operations.shield-apply': 'Shield (not a fix)',
  'operations.shield-undo': 'Undo a shield',
  'operations.cost-check': 'Check the costs',
  'operations.cost-tidy': 'Delete leftovers',
  'operations.container-check': 'Check the container images',
  'operations.container-rebuild': 'Rebuild container images',
  'operations.container-propose': 'Write proposed Dockerfile changes as files',
  'operations.function-check': 'Check the functions',
  'operations.function-fix': 'Fix functions',
  'operations.notice-drop': 'Record and match a notice',
  'operations.fix-run': 'Fix a notice',
  'operations.fix-second': 'Second approval of a critical fix',
  'operations.fix-decline-second': 'Decline a critical fix',
  'operations.fix-decline': 'Decline a fix',
  'operations.notice-answer': 'Confirm: no action needed',
  'operations.fix-rollback': 'Roll back a fix',
  'operations.notice-replied': 'The reply was sent',
  'operations.still-check': 'Check whether a fix still holds',
  'operations.still-check-all': 'Check whether all fixes still hold',
  'operations.mail-done': 'Move mail into "read"',
  'operations.mail-pull': 'Get new mail',
  'operations.memory-import': 'Import the memory of another Mac',
};
const STATES: Record<string, string> = {
  asked: 'Waits for a second person',
  approved: 'Approved',
  started: 'Starting',
  done: 'Started on the bridge',
  failed: 'Did not start',
  unknown: 'Result not known',
  declined: 'Declined',
};
/** The job a change started, or the words of its refusal. */
const outcome = (r: RequestView): Pick<OperationRow, 'jobId' | 'pendingId' | 'said'> => {
  const result = r.result as {
    jobId?: unknown;
    runId?: unknown;
    pendingId?: unknown;
    error?: unknown;
  } | null;
  // A fix run of a notice answers a run id, or a critical fix that waits for a second manager (slice 5).
  const job = result?.jobId ?? result?.runId;
  return {
    ...(typeof job === 'string' ? { jobId: job } : {}),
    ...(typeof result?.pendingId === 'string' ? { pendingId: result.pendingId } : {}),
    ...(typeof result?.error === 'string' ? { said: result.error } : {}),
  };
};
/** A notice fix may or may not restart a server: the console cannot know it from the request alone (the bridge keeps
 * that), so its approvals keep the old "Approve outside the window" for every one. */
const NOTICE_FIXES = new Set(['operations.fix-run', 'operations.fix-second']);
/** What a request's own input says about a restart. Every other fixed change restarts nothing. */
const restarts = (action: string, input: unknown): Pick<OperationRow, 'restart'> => {
  if (NOTICE_FIXES.has(action)) return {};
  if (action === 'operations.patch-install') {
    return { restart: !!input && typeof input === 'object' && (input as InstallInput).restart === true };
  }
  return { restart: false };
};

/** The state of the decided second approval of each critical fix, by the fix's pending id. That fix's first row takes
 * this state (and the words that go with it) from here and nowhere else. A fix that was started stays started: a later
 * request for the same fix (a duplicate, refused because the pending approval is already used) never changes it.
 * A decline of the second approval that was carried out ends the first row as "Declined" (Goal O, #592). */
export const secondOutcomes = (
  requests: RequestView[],
  declines: RequestView[] = [],
): Map<string, string> => {
  const outcomes = new Map<string, string>();
  for (const r of [...requests].reverse()) {
    const pendingId = (r.input as { pendingId?: unknown } | null)?.pendingId;
    if (typeof pendingId !== 'string' || r.state === 'asked') continue;
    const had = outcomes.get(pendingId);
    // A later refused duplicate never hides a started, running or unknown result.
    if (had === 'done' || (had && had !== 'failed' && r.state === 'failed')) continue;
    outcomes.set(pendingId, r.state);
  }
  for (const r of declines) {
    const pendingId = (r.input as { pendingId?: unknown } | null)?.pendingId;
    if (typeof pendingId !== 'string' || r.state !== 'done') continue;
    // Only a fix that did not start can read "Declined": a started, running or unknown result keeps its own words.
    const second = outcomes.get(pendingId);
    if (second === undefined || second === 'failed') outcomes.set(pendingId, 'declined');
  }
  return outcomes;
};

const pendingOf = (r: RequestView): string | undefined => {
  const id = (r.result as { pendingId?: unknown } | null)?.pendingId;
  return typeof id === 'string' && id ? id : undefined;
};

/** Changes that only write a line in the log: nothing is sent to a server, so their row never says "Started". */
const RECORDS: Record<string, string> = {
  'operations.fix-decline': 'Decline recorded',
  'operations.fix-decline-second': 'Decline recorded',
  'operations.notice-answer': 'Confirmation recorded',
  'operations.notice-replied': 'Reply recorded',
};

/** The state and the words of a request's row: one rule, so the badge and the text cannot disagree. A critical fix's first
 * row follows its second approval (done, failed, unknown ...) or waits for it ("asked"); every other row shows its own. */
const rowState = (
  action: string,
  r: RequestView,
  seconds: Map<string, string>,
): { state: string; stateText: string } => {
  const pending = pendingOf(r);
  if (!pending && r.state === 'done' && RECORDS[action])
    return { state: r.state, stateText: RECORDS[action] };
  if (!pending) return { state: r.state, stateText: STATES[r.state] ?? r.state };
  const second = seconds.get(pending);
  return second
    ? { state: second, stateText: STATES[second] ?? second }
    : { state: 'asked', stateText: 'Waits for a second manager' };
};

export const operationRows = (
  action: string,
  requests: RequestView[],
  window: RestartWindow | null = null,
  seconds: Map<string, string> = new Map(),
): OperationRow[] => {
  const rows = requests.map((r) => ({
    // The command's name and its journal id: the page's Approve needs both (`patch-install.<id>`).
    id: `${action.slice('operations.'.length)}.${r.id}`,
    command: r.id,
    action,
    name: NAMES[action] ?? action,
    target: r.target,
    askedBy: r.askedBy,
    askedAt: r.askedAt,
    // A critical fix after its first approval waits for a second manager: nothing ran yet (slice 5).
    ...rowState(action, r, seconds),
    decidedBy: r.decidedBy ?? '',
    window,
    ...restarts(action, r.input),
    ...outcome(r),
    // A fix that was started or declined waits for no one: its row offers no second approval again.
    ...(pendingOf(r) && ['done', 'declined'].includes(seconds.get(pendingOf(r)!) ?? '')
      ? { pendingId: undefined }
      : {}),
  }));
  // Every row that did not run says why, in plain words (Goal N, #577): the bridge's own words when it gave them; a
  // request that waits while a newer one for the same change exists says so; a refusal with no words says that.
  return rows.map((row, i) => {
    if (row.state !== 'failed' && row.state !== 'asked') return row;
    const newer = requests.some(
      (o, j) =>
        j !== i &&
        o.target === row.target &&
        // The same change means the same input too: two critical fixes share one target but are different fixes.
        JSON.stringify(o.input) === JSON.stringify(requests[i].input) &&
        o.seq > requests[i].seq &&
        // A newer request that failed or was declined will not run, so it must not send anyone away from this one.
        rows[j].state !== 'failed' &&
        rows[j].state !== 'declined',
    );
    if (row.state === 'asked')
      return newer ? { ...row, said: 'A newer request already does this. Decide that one.' } : row;
    return row.said
      ? row
      : {
          ...row,
          said: newer
            ? 'A newer request already does this.'
            : 'The bridge gave no reason. The Audit page has the line.',
        };
  });
};
