// The Operations module (docs/foundation/M4.md): the old Operations cards as read pages. It changes nothing.
// MOCK: the old cards' own sample, from a fresh start (app/src/sampleOps.ts, its read functions only).
// LIVE: the bridge's read route of the card, with the person's session. The bridge reads AWS; the console does not.
import { CARDS, type Card } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { READER, Refusal } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { OPERATIONS_ACTIONS } from './actions.ts';

export { OPERATIONS_ACTIONS };

/** The old card's sample answer. Only the read functions: nothing of the sample changes. */
const SAMPLE: Record<Card, () => unknown> = {
  patching: () => sampleOps.patching(),
  images: () => sampleOps.images(),
  rules: () => sampleOps.rules(),
  containers: () => sampleOps.containers(),
  functions: () => sampleOps.functions(),
  costs: () => sampleOps.costs(),
};

/**
 * A fresh sample has no rule, container, function or cost check yet. As a person presses "Check" on the old card, the server runs the sample's
 * own check once, on its own copy of the sample: nothing outside this process changes (M4.md, decision 2).
 */
function checkSample(): void {
  if (!sampleOps.rules().checked) {
    const { jobId } = sampleOps.ruleCheck();
    // The sample answers "running" on the first look and "done" on the second.
    sampleOps.ruleJob(jobId);
    sampleOps.ruleJob(jobId);
  }
  if (!sampleOps.costs().checked) sampleOps.costCheck();
  if (!sampleOps.containers().checked) {
    const { jobId } = sampleOps.containerCheck();
    sampleOps.containerJob(jobId);
    sampleOps.containerJob(jobId);
  }
  if (!sampleOps.functions().checked) {
    const { jobId } = sampleOps.functionCheck();
    sampleOps.functionJob(jobId);
    sampleOps.functionJob(jobId);
  }
}

export function operationsModule(): ServerModule {
  return {
    id: 'operations',
    actions: OPERATIONS_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      if (!live) checkSample();
      for (const card of CARDS) {
        kit.get(`/v1/operations/${card}`, 'operations.read', async (c) => {
          if (!live) return c.json(SAMPLE[card]());
          if (!c.var.bridge) throw new Refusal(503, 'The bridge on this Mac does not answer.');
          const answer = await c.var.bridge.card(card);
          // The Costs answer names the owner's list file (a path on this Mac). A signed-out reader never sees a file path (#265).
          if (card === 'costs' && c.var.actor === READER && answer && typeof answer === 'object') {
            const { listFile: _path, ...rest } = answer as Record<string, unknown>;
            return c.json(rest);
          }
          return c.json(answer);
        });
      }
    },
  };
}
