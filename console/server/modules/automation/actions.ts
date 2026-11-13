// The Automation module's rows of the policy table (M3 slice 5: the second look).
// Everyone reads. Ops or a manager asks to promote or stop a fix type, or to change a fleet setting; a manager
// decides, and never the one who asked (M5 slice 6).
import type { Policy } from '../../kernel/auth.ts';

export const AUTOMATION_ACTIONS: Policy = {
  'automation.read': ['reader', 'ops', 'manager'],
  'automation.promote': ['ops', 'manager'],
  'automation.demote': ['ops', 'manager'],
  'automation.fleet': ['ops', 'manager'],
  'automation.decide': ['manager'],
};
