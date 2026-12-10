// What every Operations page shows (docs/foundation/M4.md): number tiles and panels of rows, from the old card's
// answer. Pure: the card files make these facts, and Card.tsx draws them. No page counts again.
import type { ExplainableRow } from '../../../../contract/explainrows.ts';
import type { Call } from '../../../../../app/src/core/call.ts';
import type { RowReview } from '../../../../contract/review.ts';
import type { Decided } from '../../../../contract/decided.ts';
import type { DeferralEvidence } from '../../../../contract/deferrals.ts';
import { plural } from '../../../../../app/src/core/plural.ts';

export type Tone = 'plain' | 'info' | 'ok' | 'warn' | 'danger';
/** The icons a fact may name. Card.tsx maps them to the kit's icons. */
export type IconName =
  | 'servers'
  | 'patch'
  | 'restart'
  | 'due'
  | 'image'
  | 'old'
  | 'security'
  | 'fix'
  | 'clean'
  | 'cost'
  | 'container'
  | 'fn'
  | 'notChecked';
/** One number tile. `at`: a time the page writes after the note. */
export interface Fact {
  id: string;
  label: string;
  value: string;
  tone: Tone;
  note: string;
  icon: IconName;
  at?: string;
}
/** One row of a panel. `at`: a time the page writes after the text. `ticked`: the row is one of the fixes the page asks
 * for, with a tick box; this is its tick when the page opens (row 41). */
export interface Row {
  id: string;
  title: string;
  text: string;
  badge?: { text: string; tone: Tone };
  at?: string;
  ticked?: boolean;
  /** Goal F, M6: the row can be explained (its fixed facts and its plain reading). The page adds an Explain button. */
  explain?: ExplainableRow;
  /** Goal G (#545): the call on this row, so the page can filter by it. */
  call?: Call;
  /** Goal P (#593): the row's verdict and score card, for the drawer and the "Needs review" filter. */
  review?: RowReview;
  /** Goal Q (#594): the earlier decisions about the row's CVE numbers. Null: the log was not read. */
  seen?: Decided[] | null;
  /** Goal I (#556): the row can be deferred by a person, or it has a deferral that stands or reopened. The call word does not change. */
  defer?: RowDefer;
  /** The deferral on this row: standing, or reopened (its day passed or its evidence changed). Counted by the page's filter. */
  deferState?: 'standing' | 'reopened';
  /** Goal J (#561): a missing patch names its package and the servers that miss it, so the drawer can look where that package listens. */
  listen?: { pkg: string; servers: string[]; cves?: string[] };
  /** A row derived from the rows of one call (the restart groups): it follows that call's filter but is never counted as a finding. */
  follows?: Call;
}
/** What a drawer needs to record or end a deferral on one row. `standing`: the deferral that is on the row, read again now. */
export interface RowDefer {
  key: string;
  label: string;
  evidence: DeferralEvidence;
  /** The row's call is "Defer for now" now, so a person may record a deferral. */
  canDefer: boolean;
  standing?: { id: string; state: 'standing' | 'reopened'; words: string };
}
export interface PanelFacts {
  title: string;
  hint: string;
  rows: Row[];
  empty: string;
}
/** One page. `empty`: nothing to show at all (no server runs), said in place of the tiles. */
export interface CardFacts {
  summary: string;
  /** Goal G (#545): lines under the summary when rows carry a call: the age of the evidence, what is not assessed, what was read. */
  callNote?: string[];
  tiles: Fact[];
  panels: PanelFacts[];
  running: boolean;
  empty?: string;
}

export const NOT_CHECKED = 'Not checked';
const DAY = 86_400_000;

/** When the next run is due: "Now", or "In 3 days". */
export const dueIn = (due: { at: string; overdue: boolean }, now: Date): string =>
  due.overdue
    ? 'Now'
    : `In ${plural(Math.max(1, Math.ceil((Date.parse(due.at) - now.getTime()) / DAY)), 'day')}`;

/** A row with a time, or the words for "none". */
export const timeRow = (id: string, title: string, at: string | undefined, none = 'None yet'): Row => ({
  id,
  title,
  text: at ? '' : none,
  ...(at ? { at } : {}),
});

/** One button of a card (M5): a fixed command, shown only to a person whose role may ask for it. */
export interface CardCommand {
  id: string;
  title: string;
  /** The command's action, for example "operations.patch-install". Its last part names the route. */
  action: string;
  input: unknown;
  /** What the page says when the server took it. */
  said: string;
  /** What the server's answer must say before the page says `said`: a job started (the default); "asked" (a change
   * waits for a second person); "done" (a check whose answer is the card itself, at once). */
  ends?: Ends;
  /** Shown, but not offered: nothing is ticked, so there is nothing to ask (row 41). */
  disabled?: boolean;
}
/** The server's answer to an ask or an approval: the journal's request. */
export interface Answered {
  command: {
    state: string;
    result?: { jobId?: unknown; runId?: unknown; pendingId?: unknown; error?: unknown } | null;
  };
}
/** `said` only when the answer confirms it: asked (a change), or done with a job (a start). Otherwise the
 * refusal's words: the journal answers 200 with "failed" when the bridge refused or did not answer. */
export type Ends = 'job' | 'asked' | 'done';
export function confirmed(answer: Answered, said: string, ends: Ends = 'job'): string {
  const { state, result } = answer.command;
  // A fix run of a notice answers a run id (slice 5); a card's work, a job id.
  const job = state === 'done' && typeof (result?.jobId ?? result?.runId) === 'string';
  if (ends === 'job' ? job : state === ends) return said;
  if (typeof result?.error === 'string' && result.error) throw new Error(result.error);
  throw new Error(
    state === 'unknown'
      ? 'The bridge did not say whether the work started. Its page shows it.'
      : 'The work did not start.',
  );
}

/** What an approval's answer means (PR #270): a critical fix that waits for a second manager, a fix run to follow, a
 * job that started, or a change that is done at once (`{ ok: true }`: a decline, a confirm, a roll-back). Anything
 * that is not done throws the refusal's words. */
export type Approved =
  { kind: 'waits' } | { kind: 'run'; runId: string } | { kind: 'job' } | { kind: 'done' };
export function approved(answer: Answered): Approved {
  const { state, result } = answer.command;
  if (state !== 'done') {
    if (typeof result?.error === 'string' && result.error) throw new Error(result.error);
    throw new Error(
      state === 'unknown'
        ? 'The bridge did not say whether the work started. Its page shows it.'
        : 'The work did not start.',
    );
  }
  if (typeof result?.pendingId === 'string') return { kind: 'waits' };
  if (typeof result?.runId === 'string') return { kind: 'run', runId: result.runId };
  if (typeof result?.jobId === 'string') return { kind: 'job' };
  return { kind: 'done' };
}

/** The words after an approval that is done at once. The bridge answers a roll-back at once and goes on with it in the
 * background (bridge/server.ts): it only started, and Audit shows its end (PR #270). */
export const doneWords = (name: string): string =>
  name === 'shield-apply' || name === 'shield-undo'
    ? 'Approved. It ran. Audit says whether it held, and offers the undo.'
    : name === 'fix-rollback'
      ? 'Approved. The roll-back started on the bridge; Audit shows when it ends.'
      : 'Approved. Done.';

/** One fix run of a notice, as the bridge (or the sample) answers it. */
export interface RunAnswer {
  state: string;
  results?: { server: string; status: string }[];
  error?: unknown;
  proof?: { batches?: { state: string; sick?: string[] }[] };
}
/** How a finished run ended (PR #270). Only every server fixed and healthy is "ran"; an error, a server that was not
 * healthy after its fix, a stop, or a server not fixed throws, so the page shows it as a problem. Counts servers. */
export function runVerdict(run: RunAnswer): string {
  if (typeof run.error === 'string' && run.error) throw new Error(`The fix did not complete: ${run.error}`);
  const batches = run.proof?.batches ?? [];
  const results = run.results ?? [];
  const sick = [...new Set(batches.flatMap((b) => b.sick ?? []))];
  if (sick.length)
    throw new Error(`The fix stopped: ${sick.join(', ')} not healthy after the fix. A person looks.`);
  const open = [...new Set(results.filter((r) => r.status !== 'fixed').map((r) => r.server))];
  if (batches.some((b) => b.state === 'unhealthy' || b.state === 'stopped'))
    throw new Error(
      `The fix stopped before every server was done${open.length ? `: ${open.join(', ')} not fixed` : ''}. A person looks.`,
    );
  const servers = [...new Set(results.map((r) => r.server))];
  if (open.length || !servers.length)
    throw new Error(
      `The fix ended: ${servers.length - open.length} of ${plural(servers.length, 'server')} fixed. A person looks${open.length ? ` at ${open.join(', ')}` : ''}.`,
    );
  return `The fix ran: ${plural(servers.length, 'server')} fixed and healthy.`;
}

/** A change's button: it waits for a manager who did not ask. `id` is the command's name. */
export const asked = (id: string, title: string, input: unknown): CardCommand => ({
  id,
  title,
  action: `operations.${id}`,
  input,
  said: 'Asked. A manager who did not ask decides, in Approvals.',
  ends: 'asked',
});
/** A check's button: it runs at once and starts a job that the page follows. */
export const checkNow = (id: string): CardCommand => ({
  id,
  title: 'Check now',
  action: `operations.${id}`,
  input: {},
  said: 'Check started. This page follows it.',
});
