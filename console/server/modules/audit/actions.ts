// The Audit module's rows of the policy table. A table, with no code.
// The old page shows the log to everyone who can open it on this Mac, and lets everyone export it. The same here.
import type { Policy } from '../../kernel/auth.ts';

export const AUDIT_ACTIONS: Policy = {
  'audit.read': ['reader', 'ops', 'manager'],
  // A read with a body: it changes nothing.
  'audit.export': ['reader', 'ops', 'manager'],
  // AWS's record of a line (M5 slice 6): the bridge reads AWS for a signed-in person.
  'audit.trail': ['ops', 'manager'],
};
