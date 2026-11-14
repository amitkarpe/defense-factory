// The name of a pasted notice, for the bridge (#245, item 13). A paste that reads as a table keeps a table name, so
// the bridge reads it as one and spends no tokens. Prose gets the old page's own name, so the AI reader reads it.
// A table whose header the reader could not use is still a table (#253, finding 2): a CSV is never sent to the AI
// reader, so the table reader's own message about the columns is what a person sees.
import { parseAdvisory, splitCsv } from '../../../../../app/src/core/advisory.ts';

export const TABLE_NAME = 'pasted.csv';
export const PROSE_NAME = 'pasted-notice.txt';

/** A cell of a line that names columns: a short label, not a sentence. */
const LABEL = /^[A-Za-z0-9][A-Za-z0-9 _/()#-]{0,39}$/;
const CVE = /CVE-\d{4}-\d{4,7}/i;

/**
 * The first line names the columns: two or more comma-separated labels, each of a few words, no cell empty, no
 * CVE number in the line (a header does not name one, a pasted sentence does).
 */
export function namesColumns(text: string): boolean {
  const first = splitCsv(text).find((cells) => cells.some((cell) => cell.trim() !== ''));
  if (!first) return false;
  const cells = first.map((cell) => cell.trim());
  if (cells.length < 2 || cells.length > 12) return false;
  if (CVE.test(cells.join(','))) return false;
  return cells.every((cell) => LABEL.test(cell) && cell.split(/\s+/).length <= 4);
}

/** A pasted table: the reader found rows, or the first line names the columns. Anything else is free text. */
export const pastedName = (text: string): string =>
  parseAdvisory(text, TABLE_NAME).items.length > 0 || namesColumns(text) ? TABLE_NAME : PROSE_NAME;
