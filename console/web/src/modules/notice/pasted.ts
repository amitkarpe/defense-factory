// The name of a pasted notice, for the bridge (#245, item 13). A paste that reads as a table keeps a table name, so
// the bridge reads it as one and spends no tokens. Prose gets the old page's own name, so the AI reader reads it.
// The shape decides, not the rows: a table with no valid row is still a table, and the bridge names its problem.
import { parseAdvisory } from '../../../../../app/src/core/advisory.ts';

export const TABLE_NAME = 'pasted.csv';
export const PROSE_NAME = 'pasted-notice.txt';

/** Prose: no JSON, and a first line that names no column. */
const NOT_A_TABLE = /: (the first line must name the columns|this is not valid JSON)/;

export function pastedName(text: string): string {
  const { items, problems } = parseAdvisory(text, TABLE_NAME);
  return !items.length && problems.some((p) => NOT_A_TABLE.test(p)) ? PROSE_NAME : TABLE_NAME;
}
