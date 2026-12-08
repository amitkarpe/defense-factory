// Plain words for one notice, from the fields already on its row. No network, no model, no new fact.
// One builder: the drawer of the list and the result of "Read a notice" both call `explainNotice`, so there is one text
// and one place to read it. There is no route for it: the console never calls AWS (ADR 0007).
//
// The AgentCore reader (Goal F, #467, milestone 2; ADR 0008). The rule it follows:
//  1. The answer says who wrote it: `by: 'fields'` (this file) or `by: 'reader'` (`AiExplanation`, below).
//  2. The reader gets only the row's own fields (`aiFacts`): a fixed shape, no free question, no tool. Its two sentences are kept only
//     with a source (milestone 3: What / Why / Next step, each line with the field or the document line it comes from).
//  3. The bridge calls the reader, never the browser or the console server. The console asks the bridge (`notice-explain`).
//     When the reader is off or fails, the `by: 'fields'` text above stays and the page says it was not the AI.
//  4. The reply carries the trace id of the reader's call, so a person can find it. The page shows it as plain text.
import { CALL_LIMITS, callLine } from '../../app/src/core/call.ts';
import { intelSummary } from '../../app/src/core/intel.ts';
import type { SourcedPart } from '../../app/src/core/sources.ts';
import { TEXT_IN_LAB } from '../../app/src/core/advisory.ts';
import type { NoticeRow } from './notice.ts';

/** One labelled part of a reading: What it is, Why (only a real reason), Next step. Each line is one fact or one step. */
export interface Reading {
  label: 'What' | 'Why' | 'Next step';
  lines: string[];
}

/** A reading and who wrote it. */
export interface Explanation {
  by: 'fields' | 'reader';
  parts: Reading[];
}

/** Who reads: a person who may ask to fix, a signed-out reader in Sample, a signed-out reader in LIVE, or anyone in pilot mode (read only). */
export type Viewer = 'asks' | 'sample-reader' | 'live-reader' | 'pilot-reader';

export const viewerOf = (mayAsk: boolean, live: boolean, pilot = false): Viewer =>
  pilot ? 'pilot-reader' : mayAsk ? 'asks' : live ? 'live-reader' : 'sample-reader';

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The reader's own line for a notice as text in Sample mode (Sample reads tables only). It is the file's sentence, not a
 * reason, so the reading says the same fact once, in plain words, in the next step instead (Issue #506, item 1). */
const isTextLimit = (line: string): boolean => line.trim().endsWith(TEXT_IN_LAB);

/** Said of a file that gave no rows at all and is not a notice as text: an empty table, or a picture nothing can read. */
export const NO_ROWS = 'No rows were read from this file. Drop it again as CSV, Excel or JSON.';

/** Said of a scan answer that gave no rows (cut short or failed): the file is not the problem, the scan is (Goal C, M5). */
export const SCAN_AGAIN = 'Run the scan again.';

/** Said of a notice that arrived as text (Issue #506): "drop it again as CSV" is no next step for a product's own words. It
 * is NOT an all-clear: nothing of the notice was read here, so it stays open until the lab's reader or a person reads it. */
export const TEXT_NOTICE =
  'This notice was not read here: it came as text, and Sample reads tables only. Nothing is decided yet. The AI reader reads it in the lab, or a person reads it.';

/** The fixed Systems Manager commands of a fix, by their short names (lab/servers.yaml; the bridge runs the first, then the second).
 * A fixed table: the page never takes a command name from a notice or from the reader's words (ADR 0008). */
export const FIX_COMMAND = 'update-packages';
export const READ_BACK_COMMAND = 'check-packages';

/** The one line that says what a fix would run: the fixed commands and the server count. Nothing of the notice's
 * own words, no instance id, no account. Empty when the notice offers no fix (Goal B2, #468). */
export function fixPlan(row: NoticeRow): string[] {
  if (row.state !== 'fixes' || row.fixes.length === 0) return [];
  return [
    `A fix would run the fixed command ${FIX_COMMAND} on ${count(row.servers, 'server')}, then read each server back with ${READ_BACK_COMMAND}.`,
  ];
}

/** What the reading did to the system: the same fixed words every time. It is true because a reading only reads. */
export const NOTHING_WRITTEN = 'Nothing has been written.';

/** After an AI explanation: the explanation is one line in Audit (read-only, no approval), so the page names what it did not write. */
export const NOTHING_WRITTEN_AFTER_AI =
  'Nothing has been written to a server. The AI explanation is one line in Audit.';

/** The parts of one reading. Every word is a field that the row already holds, or a fixed phrase of this page. */
export function explainNotice(row: NoticeRow, viewer: Viewer): Explanation {
  const critical = row.fixes.filter((fix) => fix.critical);

  // What: facts of the row. One line each.
  const what: string[] = [`${row.id}: ${row.stateText}.`];
  // A scan has one row for each CVE (openssl and openssl-libs share a CVE), so a scan says what its count is.
  const per = row.source ? ' (one per CVE)' : '';
  if (row.items === 0) what.push('0 rows read.');
  else
    what.push(
      `${count(row.items, 'row')} read${per}; ${count(row.servers, 'server')} ${row.servers === 1 ? 'needs' : 'need'} a fix.`,
    );
  for (const fix of row.fixes) {
    what.push(
      `${fix.pkg} → ${fix.fixedVersion} (${fix.cves}) on ${count(fix.servers, 'server')}; urgency ${fix.urgency}.`,
    );
    // Goal G (#545): what the CISA list and EPSS say about this fix. A source that was not read says so.
    if (fix.intel?.length) what.push(`Exploit intel for ${fix.pkg}: ${intelSummary(fix.intel)}.`);
    if (fix.call) what.push(`Call for ${fix.pkg}: ${callLine(fix.call)}`);
  }
  // Goal H (#551): findings with no fixed version: nothing to apply, each still open.
  for (const w of row.watch ?? [])
    what.push(`No fix yet: ${w.pkg} on ${w.server} (${w.cves}); rated ${w.severity}. ${callLine(w.call)}`);
  if (row.watchTotal)
    what.push(
      `${row.watchTotal - (row.watch?.length ?? 0)} more findings have no fixed version.${row.watchLeft ? ` ${row.watchLeft}` : ''}`,
    );
  if (row.fixes.some((f) => f.call) || row.watch?.length) what.push(CALL_LIMITS);
  if (row.notHere.length) what.push(`No server has ${row.notHere.join(', ')}.`);
  if (row.answers)
    what.push(
      `The four answers: fix ${row.answers.fix}, hosted ${row.answers.hosted}, not ours ${row.answers.notOurs}, needs a person ${row.answers.person}.`,
    );
  for (const line of row.handled ?? []) what.push(line);
  if (row.sameAs) what.push(row.sameAs);
  for (const line of row.safe ?? []) what.push(`Closed by a second source: ${line}`);

  // Why: only a real reason. A critical fix, a row for a person, a problem with the file.
  const why: string[] = [];
  for (const fix of critical) why.push(`${fix.pkg}: ${fix.critical} A critical fix needs two approvals.`);
  for (const line of row.person) why.push(`A person checks: ${line}`);
  // The reader's "a notice as text" line is the file's own sentence, and the next step says what it means (Issue #506).
  for (const line of row.problems) if (!isTextLimit(line)) why.push(line);

  // Next step: it fits the reader. A reader who cannot ask is told how to ask.
  const textNotice = row.items === 0 && row.fixes.length === 0 && row.problems.some(isTextLimit);
  const next: string[] = [];
  if (row.behind)
    next.push('Read the notice again in a few minutes: the scanner may not be finished with these servers.');
  if (textNotice) next.push(TEXT_NOTICE);
  else if (row.items === 0) next.push(row.source ? SCAN_AGAIN : NO_ROWS);
  if (row.state === 'fixes') {
    // Pilot mode is read only: nothing is recorded, so no fix is offered there.
    if (viewer === 'pilot-reader') next.push('Pilot mode only reads: nothing is recorded and nothing runs.');
    else {
      const who =
        viewer === 'asks'
          ? 'Ask'
          : viewer === 'live-reader'
            ? 'Sign in to ask'
            : 'Pick a person in the header to ask';
      next.push(
        `${who} to fix. A manager decides in Approvals${critical.length ? ', and a critical fix then needs a second manager' : ''}.`,
      );
    }
  }
  if (row.items > 0 && (row.state === 'person' || row.person.length || row.problems.length))
    next.push('A person reads the rows marked for a person and decides. Nothing runs.');
  // No rows, but the reader left the notice to a person (the LIVE AI reader returned an unread answer): say so too.
  if (row.items === 0 && row.person.length) next.push('A person reads the notice and decides. Nothing runs.');
  // A hosted or not-ours row that no person confirmed yet is not "nothing": "Read a notice" asks for the confirmation
  // before it records (ReadNotice `toAnswer`, the same test). Pilot mode records nothing, so it asks for none.
  const unconfirmed =
    viewer === 'pilot-reader'
      ? []
      : (row.register ?? []).filter((r) => (r.outcome === 'hosted' || r.outcome === 'not-ours') && !r.before);
  if (unconfirmed.length)
    next.push(
      `A person confirms ${unconfirmed.map((r) => r.name).join(', ')} (hosted or not ours) before the notice is recorded.`,
    );
  if (row.state === 'nothing' && !next.length) next.push('No action is needed.');

  const parts: Reading[] = [{ label: 'What', lines: what }];
  if (why.length) parts.push({ label: 'Why', lines: why });
  if (next.length) parts.push({ label: 'Next step', lines: next });
  return { by: 'fields', parts };
}

/** Who wrote an AI explanation (the one word, so no module spells it). */
export const BY_AI = 'reader' as const;

/**
 * The AI reader's answer for one row (milestone 3): What, Why and Next step, and the trace id of its call ('' when the route has none).
 * Every line has a source: a field of the row, or a line of the documents with its file and quote (app/src/core/sources.ts).
 * A sentence with no source never gets here: the bridge does not build it, and the console route drops it again.
 */
export interface AiExplanation {
  by: typeof BY_AI;
  parts: SourcedPart[];
  trace: string;
  /** Goal Q (#594): names the bridge's own copy of this answer, so a person can save it as a note. */
  answerId?: string;
  /** What the call used: the model, the tokens and the seconds the console waited. Absent when the bridge did not say (no footer then). */
  usage?: AiUsage;
}

export interface AiUsage {
  model: string;
  tokensIn: number;
  tokensOut: number;
  seconds: number;
}

/** The one footer line under an AI answer: "Model claude-sonnet-5-5 · 1,610 tokens in, 69 out · 2.3 s". */
export function showAiUsage(u: AiUsage): string {
  const n = (x: number) => x.toLocaleString('en-US');
  return `Model ${u.model} · ${n(u.tokensIn)} tokens in, ${n(u.tokensOut)} out · ${u.seconds.toFixed(1)} s`;
}

/** The usage the bridge sent, checked again: a short model name and whole token counts, or nothing. */
export function checkAiUsage(raw: unknown, seconds: number): AiUsage | undefined {
  const u = (raw ?? {}) as Partial<AiUsage>;
  const whole = (x: unknown): x is number =>
    typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1e9;
  if (
    typeof u.model !== 'string' ||
    !/^[A-Za-z0-9._:/-]{1,80}$/.test(u.model) ||
    !whole(u.tokensIn) ||
    !whole(u.tokensOut)
  )
    return undefined;
  return {
    model: u.model,
    tokensIn: u.tokensIn,
    tokensOut: u.tokensOut,
    seconds: Math.round(seconds * 10) / 10,
  };
}

/** The one thing the console sends to the reader: the row's own fields, in the bridge's fixed shape (app/src/core/explainfacts.ts). */
export function aiFacts(row: NoticeRow) {
  return {
    kind: 'notice row',
    name: row.id,
    state: row.stateText,
    rows_read: row.items,
    servers_needing_fix: row.servers,
    servers_fixed: 0,
    packages: row.fixes.map((fix) => ({
      package: fix.pkg,
      fixed_version: fix.fixedVersion,
      cves: fix.cves,
      servers: fix.servers,
    })),
    not_on_any_server: row.notHere,
    for_a_person: [...row.person, ...row.problems],
  };
}
