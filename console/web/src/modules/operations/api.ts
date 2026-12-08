// What another page module may use of Operations: a change's ask, in the same words and with the same second look
// as the Operations buttons (Goal 42, slice 2.2). No page internals leave this module.
import type { AiExplanation } from '../../../../contract/explain.ts';
import { confirmed, type Answered } from './facts.ts';

export { asked, confirmed, type Answered } from './facts.ts';
// Goal N (#577): the Today wizard reads the Patching page's own rows (the call and the deferral of each missing patch).
export { patchingFacts } from './patching.ts';
export type { Row } from './facts.ts';

// Goal Q (#594): "Save as note" for one AI answer. It names the bridge's copy; the page sends no words.
/** The save for this answer, or nothing when there is no copy to name or this person may not. */
export function noteSaver(
  answer: AiExplanation | null,
  kit: { may(action: string): boolean; post<A>(path: string, body: unknown): Promise<A> },
): (() => Promise<void>) | undefined {
  const answerId = answer?.answerId;
  if (!answerId || !kit.may('notice.note')) return undefined;
  return async () => {
    const said = await kit.post<Answered>('/v1/notice/commands/note', { input: { answerId } });
    confirmed(said, '', 'done');
  };
}
