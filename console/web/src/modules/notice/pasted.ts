// The name of a pasted notice, for the bridge (#245, item 13). A paste that reads as a table keeps a table name, so
// the bridge reads it as one and spends no tokens. Prose gets the old page's own name, so the AI reader reads it.
import { parseAdvisory } from '../../../../../app/src/core/advisory.ts';

export const TABLE_NAME = 'pasted.csv';
export const PROSE_NAME = 'pasted-notice.txt';

export const pastedName = (text: string): string =>
  parseAdvisory(text, TABLE_NAME).items.length > 0 ? TABLE_NAME : PROSE_NAME;
