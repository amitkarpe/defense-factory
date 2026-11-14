// The two kinds of an Operations command (docs/foundation/M5.md, decision 2): a change of the closed bridge list has
// the second look; a check only reads, so the person who asks runs it at once. Shared by commands.ts and fixes.ts.
import type { BridgeOperation } from '../../../contract/operations.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { OperationCommand } from '../../kernel/module.ts';

export const fields = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
export const text = (raw: unknown, max: number): string =>
  typeof raw === 'string' && raw.length <= max ? raw.trim() : '';

export const DECIDE = 'operations.decide';

/** A change of the closed list with a fixed input: the second look, then the one bridge route (or the sample). */
export const change = <I>(
  operation: BridgeOperation,
  input: (raw: unknown) => I,
  target: (input: I) => string,
  decision?: (raw: unknown) => Record<string, unknown>,
) =>
  ({
    kind: 'operation',
    action: `operations.${operation}`,
    approve: DECIDE,
    modes: ['MOCK', 'LIVE'],
    operation,
    input,
    target,
    ...(decision ? { decision } : {}),
  }) satisfies OperationCommand<I>;
export const nothing = () => ({});

/** A check of the closed read-only list: the person who asks runs it at once (decision 2). */
export const check = (operation: BridgeOperation, target: string) =>
  ({ ...change(operation, nothing, () => target), readOnly: true }) satisfies OperationCommand<object>;
/** The exact list the person saw: the bridge (or the sample) refuses when it changed since. */
export const seen = (raw: unknown): string => {
  const set = text(fields(raw).set, 20_000);
  if (!set) throw new Refusal(400, 'Name the list that you saw.');
  return set;
};
