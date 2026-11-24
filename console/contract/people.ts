// The rows of the People module (docs/foundation/M2.md, slice 2).

/** A person of the list, or a row of the list that was left out (`problem`). */
export interface PersonRow {
  id: string;
  /** The place in the file. */
  order: number;
  name: string;
  /** "Ops engineer", "Manager", or "Left out" for a problem. */
  role: string;
  kind: 'person' | 'problem';
  /** What was wrong with a row that was left out. Empty for a person. */
  problem: string;
}

/**
 * The words a person sees for a role (Goal N, #577): the doer and the checker. The page gets a role as a policy key (the
 * header) or as the People list writes it (a row), so both are read. Stored values and server text do not change.
 */
const SHOWN: Record<string, string> = {
  ops: 'Executor (doer)',
  'ops engineer': 'Executor (doer)',
  manager: 'Approver (checker)',
};

export function roleWords(role: string): string {
  return SHOWN[role.trim().toLowerCase()] ?? role;
}
