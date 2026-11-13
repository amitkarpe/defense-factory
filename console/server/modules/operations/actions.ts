// The Operations module's rows of the policy table (docs/foundation/M4.md). Read pages only: everyone reads.
// The fixed commands (scan, install, make, fix, tidy) come in M5.
import type { Policy } from '../../kernel/auth.ts';

export const OPERATIONS_ACTIONS: Policy = {
  'operations.read': ['reader', 'ops', 'manager'],
};
