// Plain words for one notice, from the fields already on its row. No network, no model, no new fact.
import type { NoticeRow } from './notice.ts';

/** Said when the named notice is not a row we have. Nothing is invented in its place. */
export const NOT_IN_LOG = 'This notice is not in the log.';

/** One short reading of a row. Every word is a field that row already holds. */
export function explainNotice(row: NoticeRow): string {
  const fixes = row.fixes
    .map(
      (fix) =>
        `${fix.pkg} → ${fix.fixedVersion} (${fix.cves}) on ${fix.servers} server${fix.servers === 1 ? '' : 's'}`,
    )
    .join('; ');
  const lines = [`${row.id}: ${row.stateText}.`, `${row.items} rows read. ${row.servers} servers need a fix.`];
  if (fixes) lines.push(`${fixes}.`);
  if (row.notHere.length) lines.push(`No server has ${row.notHere.join(', ')}.`);
  if (row.person.length) lines.push(row.person.join(' '));
  if (row.problems.length) lines.push(row.problems.join(' '));
  return lines.join(' ');
}
