// What every Operations page shows (docs/foundation/M4.md): number tiles and panels of rows, from the old card's
// answer. Pure: the card files make these facts, and Card.tsx draws them. No page counts again.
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
/** One row of a panel. `at`: a time the page writes after the text. */
export interface Row {
  id: string;
  title: string;
  text: string;
  badge?: { text: string; tone: Tone };
  at?: string;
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
