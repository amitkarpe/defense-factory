// Plain words for one notice, from the fields already on its row. No network, no model, no new fact.
// One builder: the drawer on the page and the server route `/v1/notice/explain` (the seam that the AgentCore reader
// uses later, Goal F) both call `explainNotice`, so there is one text and one place to read it.
import type { NoticeRow } from './notice.ts';

/** Said when the named notice is not a row we have. Nothing is invented in its place. */
export const NOT_IN_LOG = 'This notice is not in the log.';

/** Said in LIVE and in pilot mode, where the list holds no sample notices: an honest empty answer, not a 404. */
export const NO_SAMPLES =
  'This list holds no sample notices here. In LIVE and in pilot mode a notice is read with "Read a notice"; nothing is made up for this list.';

/** One labelled part of a reading: What it is, Why (only when the row says why), Next step. */
export interface Reading {
  label: 'What' | 'Why' | 'Next step';
  text: string;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The parts of one reading. Every word is a field that the row already holds, or a fixed phrase of this page. */
export function explainNotice(row: NoticeRow): Reading[] {
  const critical = row.fixes.filter((fix) => fix.critical);

  const what = [
    `${row.id}: ${row.stateText}.`,
    `${count(row.items, 'row')} read; ${count(row.servers, 'server')} ${row.servers === 1 ? 'needs' : 'need'} a fix.`,
  ];
  for (const fix of row.fixes)
    what.push(`${fix.pkg} → ${fix.fixedVersion} (${fix.cves}) on ${count(fix.servers, 'server')}.`);
  if (row.notHere.length) what.push(`No server has ${row.notHere.join(', ')}.`);

  const why: string[] = [];
  for (const fix of critical) why.push(`${fix.pkg}: ${fix.critical} A critical fix needs two approvals.`);
  if (row.answers)
    why.push(
      `The four answers: fix ${row.answers.fix}, hosted ${row.answers.hosted}, not ours ${row.answers.notOurs}, needs a person ${row.answers.person}.`,
    );
  for (const line of row.handled ?? []) why.push(`Handled before: ${line}`);
  if (row.sameAs) why.push(row.sameAs);
  for (const line of row.safe ?? []) why.push(`Closed by a second source: ${line}`);
  for (const line of row.person) why.push(`A person checks: ${line}`);
  for (const line of row.problems) why.push(line);

  const next: string[] = [];
  if (row.behind)
    next.push('Read the notice again in a few minutes: the scanner may not be finished with these servers.');
  if (row.state === 'fixes')
    next.push(
      critical.length
        ? 'Ask to fix. A manager decides in Approvals, and a critical fix then needs a second manager.'
        : 'Ask to fix. A manager decides in Approvals.',
    );
  if (row.state === 'person' || row.person.length || row.problems.length)
    next.push('A person reads the rows marked for a person and decides. Nothing runs.');
  if (row.state === 'nothing' && !next.length) next.push('No action is needed.');

  const parts: Reading[] = [{ label: 'What', text: what.join(' ') }];
  if (why.length) parts.push({ label: 'Why', text: why.join(' ') });
  if (next.length) parts.push({ label: 'Next step', text: next.join(' ') });
  return parts;
}
