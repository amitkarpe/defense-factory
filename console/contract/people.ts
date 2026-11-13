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
