import type { LedgerEntry } from '../../../../../app/src/core/ledger.ts';

import { provenRows } from '../../../../../app/src/core/still.ts';

/** Goal W (#612): "Check again" is offered for a fix made on this Mac that reported a fixed server. A line from another Mac is evidence only. */
export function stillOffered(e: Pick<LedgerEntry, 'kind' | 'imported' | 'proof'>): boolean {
  return !e.imported && e.kind === 'approved' && provenRows(e.proof?.results ?? []).length > 0;
}

/**
 * A roll-back is offered only for a fix made on this Mac that still has an offer.
 * A line imported from another Mac is evidence. It never authorizes a roll-back here.
 */
export function rollbackOffered(e: Pick<LedgerEntry, 'kind' | 'imported' | 'proof'>): boolean {
  return !e.imported && e.kind === 'approved' && (e.proof?.undo ?? []).some((u) => u.state === 'offered');
}
