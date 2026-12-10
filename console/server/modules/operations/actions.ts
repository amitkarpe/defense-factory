// The Operations module's rows of the policy table (docs/foundation/M4.md, M5.md). Everyone reads.
// M5: ops or a manager asks for a change, or runs a read-only check; a manager decides, never the one who asked.
import type { Policy } from '../../kernel/auth.ts';

export const OPERATIONS_ACTIONS: Policy = {
  'operations.read': ['reader', 'ops', 'manager'],
  'operations.patch-scan': ['ops', 'manager'],
  // Goal J (#561): reads each server's own socket table (a read-only command). Nothing changes.
  'operations.listeners': ['ops', 'manager'],
  'operations.libraries': ['ops', 'manager'],
  // Goal Y (#619): the dry run reads only. The shield and its undo are changes: ops or a manager asks, a manager who did not ask decides.
  'operations.shield': ['ops', 'manager'],
  'operations.shield-apply': ['ops', 'manager'],
  'operations.shield-undo': ['ops', 'manager'],
  'operations.patch-install': ['ops', 'manager'],
  'operations.image-make': ['ops', 'manager'],
  'operations.image-replace': ['ops', 'manager'],
  'operations.image-rollback': ['ops', 'manager'],
  'operations.image-delete': ['ops', 'manager'],
  'operations.rule-check': ['ops', 'manager'],
  'operations.rule-fix': ['ops', 'manager'],
  'operations.cost-check': ['ops', 'manager'],
  'operations.cost-tidy': ['ops', 'manager'],
  'operations.container-check': ['ops', 'manager'],
  'operations.container-rebuild': ['ops', 'manager'],
  'operations.container-propose': ['ops', 'manager'],
  'operations.function-check': ['ops', 'manager'],
  'operations.function-fix': ['ops', 'manager'],
  'operations.notice-drop': ['ops', 'manager'],
  'operations.fix-run': ['ops', 'manager'],
  'operations.fix-second': ['ops', 'manager'],
  'operations.fix-decline-second': ['ops', 'manager'],
  'operations.fix-decline': ['ops', 'manager'],
  'operations.notice-answer': ['ops', 'manager'],
  'operations.fix-rollback': ['ops', 'manager'],
  'operations.notice-replied': ['ops', 'manager'],
  'operations.still-check': ['ops', 'manager'],
  'operations.still-check-all': ['ops', 'manager'],
  'operations.mail-done': ['ops', 'manager'],
  'operations.mail-pull': ['ops', 'manager'],
  'operations.memory-import': ['ops', 'manager'],
  'operations.decide': ['manager'],
};
