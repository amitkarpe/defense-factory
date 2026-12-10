// The Operations cards (docs/foundation/M4.md): the old cards' own answers, shared by the server and the page.
// MOCK: the old cards' sample (app/src/sampleOps.ts). LIVE: the bridge's read routes, as they are.
import type { RestartWindow } from '../../app/src/core/fleet.ts';

export type {
  Containers,
  Costs,
  Functions,
  Images,
  Patching,
  Rules,
  ShownWaste,
} from '../../app/src/backend.ts';

/** The cards that the console reads, each by the bridge's read route of the same name (/api/<card>). */
export const CARDS = ['patching', 'images', 'rules', 'containers', 'functions', 'costs'] as const;
export type Card = (typeof CARDS)[number];

/**
 * The fixed changes that the console may ask of the bridge (docs/foundation/M5.md, decision 1). A closed list:
 * each name posts one bridge route, and nothing else can be posted. `readOnly`: a check that only reads AWS, or a
 * change of the bridge's own mail folder, which one person may run without a second look (decision 2).
 */
export const BRIDGE_OPERATIONS = {
  'patch-scan': { path: '/api/patching/scan', readOnly: true },
  'patch-install': { path: '/api/patching/install', readOnly: false },
  'image-make': { path: '/api/images/make', readOnly: false },
  'image-replace': { path: '/api/images/replace', readOnly: false },
  'image-rollback': { path: '/api/images/rollback', readOnly: false },
  'image-delete': { path: '/api/images/delete', readOnly: false },
  'rule-check': { path: '/api/rules/check', readOnly: true },
  'rule-fix': { path: '/api/rules/fix', readOnly: false },
  'cost-check': { path: '/api/costs/check', readOnly: true },
  'cost-tidy': { path: '/api/costs/tidy', readOnly: false },
  'container-check': { path: '/api/containers/check', readOnly: true },
  'container-rebuild': { path: '/api/containers/rebuild', readOnly: false },
  // Goal E (#533): an approved fix becomes a proposed Dockerfile change, written as a file in a DF-owned folder. No push, no pull request.
  'container-propose': { path: '/api/containers/propose', readOnly: false },
  'function-check': { path: '/api/functions/check', readOnly: true },
  'function-fix': { path: '/api/functions/fix', readOnly: false },
  // The fix run of a notice (slice 5). Recording a notice only reads: it writes the drop's log line, changes no server.
  'notice-drop': { path: '/api/match', readOnly: true },
  // Goal F (#467): the AI reader explains one row, from the row's own fields. It writes nothing and runs nothing.
  'notice-explain': { path: '/api/explain', readOnly: true },
  // Goal Q (#594): a person saves one Explain answer as a line of the bridge's log. Nothing goes to AWS.
  'note-save': { path: '/api/notes/save', readOnly: true },
  'fix-run': { path: '/api/runs', readOnly: false },
  'fix-second': { path: '/api/runs/second', readOnly: false },
  'fix-decline-second': { path: '/api/runs/second/decline', readOnly: false },
  'fix-decline': { path: '/api/decline', readOnly: false },
  'notice-answer': { path: '/api/answers', readOnly: false },
  'fix-rollback': { path: '/api/rollbacks', readOnly: false },
  'notice-replied': { path: '/api/replied', readOnly: false },
  // Goal I (#556): a person's recorded wait on one "Defer for now" row. One log line, nothing runs, nothing is sent: one person, no second look.
  'deferral-record': { path: '/api/deferrals/record', readOnly: true },
  'deferral-end': { path: '/api/deferrals/end', readOnly: true },
  // Goal P (#593): a person picks the owner of one row. One log line, nothing runs: one person, no second look.
  'owner-set': { path: '/api/owners/set', readOnly: true },
  // Goal S (#606): a person answers a "Needs review" line. One log line, nothing runs: one person, no second look.
  'answer-record': { path: '/api/review-answers/record', readOnly: true },
  // Goal W (#612): does a proven fix still hold? The bridge reads the servers with its fixed read-only command and keeps the answer on the proof. Nothing changes.
  'still-check': { path: '/api/still/check', readOnly: true },
  // Goal Y (#619): a shield is NOT a fix: it stops one service of a short list and/or removes one inbound rule of this project's own group, after Approve; the undo puts both back.
  'shield-apply': { path: '/api/shield/apply', readOnly: false },
  'shield-undo': { path: '/api/shield/undo', readOnly: false },
  // Goal AB (#618): every proof of the last 90 days, read once for each server. Reads only; the answers are kept on the proofs.
  'still-check-all': { path: '/api/still/check-all', readOnly: true },
  // Automation (slice 6): promote or stop a fix type, and the fleet settings. Each writes a line of the log.
  'earned-promote': { path: '/api/earned/promote', readOnly: false },
  'earned-demote': { path: '/api/earned/demote', readOnly: false },
  'fleet-set': { path: '/api/fleet', readOnly: false },
  // The mail folder (slice 6): move the mails of a recorded notice into "read", and copy new mail from the test
  // mailbox. Each changes only the folder on the bridge's Mac: no server, no AWS, no log of a fix. One person.
  'mail-done': { path: '/api/inbox/done', readOnly: true },
  'mail-pull': { path: '/api/inbox/pull', readOnly: true },
  // The memory of another Mac (slice 6): its lab lines join this log, marked as imported. It changes no server.
  'memory-import': { path: '/api/memory/import', readOnly: false },
} as const;
export type BridgeOperation = keyof typeof BRIDGE_OPERATIONS;
export const isBridgeOperation = (name: string): name is BridgeOperation =>
  Object.hasOwn(BRIDGE_OPERATIONS, name);

/** One request of an Operations command, as the Requests list shows it (M5). */
export interface OperationRow {
  /** `<command name>.<journal id>`, for example "patch-install.4f…": one list row, and the route to decide it. */
  id: string;
  /** The request's id in the kernel's journal. */
  command: string;
  /** The command's action, for example "operations.patch-install". */
  action: string;
  name: string;
  target: string;
  askedBy: string;
  askedAt: string;
  state: string;
  stateText: string;
  decidedBy: string;
  /** The bridge's job, once the change started. */
  /** A critical fix after its first approval: it waits for a second manager (slice 5). */
  pendingId?: string;
  jobId?: string;
  /** The words of a refusal: the bridge's own, or the sample's. */
  said?: string;
  /**
   * The restart window at this read (Goal 42, slice 4.4: ADR 0010). The page words the gate from it and the
   * request's own `restart`; a GET changes nothing.
   */
  window?: RestartWindow | null;
  /**
   * This request restarts a server. Absent when the console cannot know from the request itself (a notice fix:
   * the bridge keeps that); the page then keeps the old "Approve outside the window" for every one.
   */
  restart?: boolean;
}
