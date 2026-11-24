// What the Today wizard keeps while a person goes to Approvals and back (Goal N, #577). It lives in this tab only
// (sessionStorage), as the MOCK person's choice does. It holds no secret: names of patches, a choice for each, and the
// request's id. Storage that is not there, or a value that is not ours, gives a fresh start.
import type { Choice } from './inbox.ts';

const KEY = 'df-today-wizard';

/** One row of the summary, kept when the request is asked, because the inbox changes once the install ran. */
export interface Decided {
  id: string;
  title: string;
  choice: Choice;
  /** For a Defer: what was recorded, or why it was not. */
  note: string;
}

export interface Saved {
  /** 0 to 4: Inbox, Decide, Bundle, Approval and proof, Summary. */
  step: number;
  choices: Record<string, Choice>;
  reasons: Record<string, string>;
  days: Record<string, string>;
  /** The approval request, once asked: its row id in Approvals (`patch-install.<id>`) and how many patches it covers. */
  asked?: { requestId: string; patches: number };
  decided: Decided[];
}

export const FRESH: Saved = { step: 0, choices: {}, reasons: {}, days: {}, decided: [] };

const isChoice = (x: unknown): x is Choice => x === 'now' || x === 'plan' || x === 'defer';

export function load(): Saved {
  try {
    const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return FRESH;
    const s = raw as Partial<Saved>;
    if (typeof s.step !== 'number' || s.step < 0 || s.step > 4) return FRESH;
    const choices = Object.fromEntries(Object.entries(s.choices ?? {}).filter(([, v]) => isChoice(v)));
    return {
      step: s.step,
      choices,
      reasons: s.reasons ?? {},
      days: s.days ?? {},
      ...(s.asked && typeof s.asked.requestId === 'string' ? { asked: s.asked } : {}),
      decided: Array.isArray(s.decided) ? s.decided : [],
    };
  } catch {
    return FRESH;
  }
}

export function save(s: Saved): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // The wizard works without it: only a visit to another page then starts it again.
  }
}
