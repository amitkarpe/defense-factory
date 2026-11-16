import type { LedgerEntry } from '../../../../../app/src/core/ledger.ts';

/**
 * A roll-back is offered only for a fix made on this Mac that still has an offer.
 * A line imported from another Mac is evidence. It never authorizes a roll-back here.
 */
export function rollbackOffered(e: Pick<LedgerEntry, 'kind' | 'imported' | 'proof'>): boolean {
  return !e.imported && e.kind === 'approved' && (e.proof?.undo ?? []).some((u) => u.state === 'offered');
}
