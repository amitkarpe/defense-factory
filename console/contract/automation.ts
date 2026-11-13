// The rows of the Automation module (docs/foundation/M2.md, slice 1). The server makes the words; the page shows them.

/** `promoted`: runs with no Approve. `ready`: a clean record. `earning`: not yet. `never`: always waits for Approve. */
export type FixState = 'promoted' | 'ready' | 'earning' | 'never';

/** One fix type and its earned record, as the old Earned card shows it. */
export interface FixTypeRow {
  id: string;
  /** The place of the type in the old card. */
  order: number;
  name: string;
  what: string;
  terms: string;
  never: string;
  state: FixState;
  /** The words of the state: the same for every row in that state. */
  stateText: string;
  streak: number;
  /** The record in one sentence, and the count toward the rule. */
  record: string;
  allTime: string;
  timing: string;
  /** Empty when the type is not promoted, or was not demoted. */
  promoted: string;
  demoted: string;
}

/** One fleet setting: the batch size or the restart window. */
export interface FleetRow {
  id: 'batch' | 'window';
  order: number;
  setting: string;
  value: string;
  /** Who set it, or "Default" when no line of the log set it. */
  who: string;
  /** When it was set; empty for the default. */
  at: string;
}

/** A request to promote a fix type (M3 slice 5): one person asks, a second person decides. */
export interface PromoteRow {
  /** The request's id in the kernel's journal. */
  id: string;
  type: string;
  name: string;
  askedBy: string;
  askedAt: string;
  state: string;
  stateText: string;
  decidedBy: string;
}
