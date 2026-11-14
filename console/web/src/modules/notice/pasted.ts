// The name of a pasted notice, for the bridge (#245, item 13). A paste that reads as a table keeps a table name, so
// the bridge reads it as one and spends no tokens — also when its rows do not read (#253): the table reader's own
// problem (columns, no rows) is worth more than the AI reader's "free text is not set up".
import { namesColumns } from '../../../../../app/src/core/advisory.ts';

export const TABLE_NAME = 'pasted.csv';
export const PROSE_NAME = 'pasted-notice.txt';

/** A pasted table keeps a table name: its first line names the columns, or it is JSON. Prose goes to the AI reader. */
export const pastedName = (text: string): string => {
  const trimmed = text.replace(/^﻿/, '').trim();
  if (trimmed.startsWith('{')) return TABLE_NAME; // a JSON object, even a broken one: the table reader says why
  if (trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return TABLE_NAME;
    } catch {
      // a mail that starts with "[EXTERNAL]" is still free text
    }
  }
  return namesColumns(text) ? TABLE_NAME : PROSE_NAME;
};
