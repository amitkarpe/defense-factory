// The Automation module's rows of the policy table (M3 slice 5: the second look).
// Everyone reads. Ops or a manager asks to promote a fix type; a manager decides, and never the one who asked.
import type { Policy } from '../../kernel/auth.ts';

export const AUTOMATION_ACTIONS: Policy = {
  'automation.read': ['reader', 'ops', 'manager'],
  'automation.promote': ['ops', 'manager'],
  'automation.decide': ['manager'],
};
