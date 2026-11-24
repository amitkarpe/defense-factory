// The words a person sees for a role (Goal N). The stored values stay `ops` and `manager`
// (policy keys, the people list, the sign-in): only what is shown changes.
const SHOWN: Record<string, string> = {
  ops: 'Executor (doer)',
  manager: 'Approver (checker)',
};

export function roleWords(role: string): string {
  return SHOWN[role.trim().toLowerCase()] ?? role;
}
