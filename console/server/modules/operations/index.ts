// The Operations module (docs/foundation/M4.md): the old Operations cards as read pages. It changes nothing.
// MOCK: the old cards' own sample, from a fresh start (app/src/sampleOps.ts, its read functions only).
// LIVE: the bridge's read route of the card, with the person's session. The bridge reads AWS; the console does not.
import { CARDS, type Card } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { OPERATIONS_ACTIONS } from './actions.ts';

export { OPERATIONS_ACTIONS };

/** The old card's sample answer. Only the read functions: nothing of the sample changes. */
const SAMPLE: Record<Card, () => unknown> = {
  patching: () => sampleOps.patching(),
  images: () => sampleOps.images(),
};

export function operationsModule(): ServerModule {
  return {
    id: 'operations',
    actions: OPERATIONS_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      for (const card of CARDS) {
        kit.get(`/v1/operations/${card}`, 'operations.read', async (c) => {
          if (!live) return c.json(SAMPLE[card]());
          if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
          return c.json(await c.var.bridge.card(card));
        });
      }
    },
  };
}
