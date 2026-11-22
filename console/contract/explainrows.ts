// Goal F, milestone 6 (#467): "Explain with AI" on the Patching rows. Two more kinds of row can be explained, beside the notice row:
//   scanner finding  one row of "Missing patches" (a package, its version, the servers that miss it);
//   fleet row        one row of "Servers" (one lab server and what the last scan said).
// Pure: the page builds the fixed facts and the plain reading of a row from the row's own fields. No network, no model, no new fact.
// The bridge checks the facts again (app/src/core/explainfacts.ts): a fixed list of keys, three known kinds, short text.
import type { MissingPatch, PatchState } from '../../app/src/core/patching.ts';
import type { Reading } from './explain.ts';
import { CALL_LIMITS, callLine, type CallAnswer } from '../../app/src/core/call.ts';

/** The fixed facts of one row. The same shape as a notice row's (`aiFacts`); only `kind` tells which row it is. */
export interface RowFacts {
  kind: 'scanner finding' | 'fleet row';
  name: string;
  state: string;
  rows_read: number;
  /** null: the server was never scanned, so the count is not known (the bridge then makes no "0 servers" line). */
  servers_needing_fix: number | null;
  servers_fixed: number;
  packages: { package: string; fixed_version: string; cves: string; servers: number }[];
  not_on_any_server: string[];
  for_a_person: string[];
}

/** What a row of the Patching page holds for the AI button: the fixed facts, and the reading made from the same fields. */
export interface ExplainableRow {
  facts: RowFacts;
  reading: Reading[];
}

const TEXT = 200;
const INSTALL =
  'A person who may ask can ask to install on this page. A manager who did not ask decides in Approvals.';
const SCAN_FIRST =
  'This page offers install only after every server has a scan. Scan the servers that were never checked first.';
const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, TEXT);
const count = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? '' : /(ch|sh|s|x)$/.test(word) ? 'es' : 's'}`;

/** One missing patch (a scanner finding). */
/** `extra`: Goal G (#545), the call and the intel line of this row. The AI repeats them with their sources; it cannot change them. */
export function findingRow(
  m: MissingPatch,
  installOffered: boolean,
  extra?: { call: CallAnswer | null; intel: string },
): ExplainableRow {
  const severity = m.severity || (m.security ? 'Security' : 'Other');
  const cves = m.cves.join(', ');
  const n = m.servers.length;
  const what = [
    `${m.name} ${m.version}: ${severity}.`,
    `${m.name} is not installed on ${count(n, 'server')}: ${m.servers.join(', ') || 'none'}.`,
  ];
  if (cves) what.push(`The patch fixes ${cves}.`);
  if (extra?.intel) what.push(`Exploit intel: ${extra.intel}.`);
  if (extra?.call) what.push(`Call: ${callLine(extra.call)}`, CALL_LIMITS);
  return {
    facts: {
      kind: 'scanner finding',
      name: clip(`${m.name} ${m.version}`),
      state: clip(extra?.call ? `${severity}. ${callLine(extra.call)}` : severity),
      rows_read: 1,
      servers_needing_fix: n,
      servers_fixed: 0,
      packages: [{ package: clip(m.name), fixed_version: clip(m.version), cves: clip(cves), servers: n }],
      not_on_any_server: [],
      for_a_person: [],
    },
    reading: [
      { label: 'What', lines: what },
      {
        label: 'Next step',
        lines: [installOffered ? INSTALL : SCAN_FIRST],
      },
    ],
  };
}

/** One lab server, as the last scan left it. */
export function serverRow(s: PatchState, installOffered: boolean): ExplainableRow {
  const scanned = !!s.operation;
  const state = !scanned
    ? 'Not scanned yet'
    : s.failed
      ? `${count(s.failed, 'patch')} failed${s.missing ? `, ${count(s.missing, 'patch')} missing` : ''}`
      : s.missing
        ? `${count(s.missing, 'patch')} missing`
        : 'Up to date';
  const behind = scanned && (s.missing > 0 || s.failed > 0);
  const person = [
    ...(scanned && s.restartPending ? [`Restart pending for ${count(s.restartPending, 'patch')}`] : []),
  ];
  const what = [`${s.server}: ${state}.`];
  if (scanned && s.security) what.push(`${count(s.security, 'security patch')} on it.`);
  if (scanned && s.restartPending) what.push(`A restart is pending for ${count(s.restartPending, 'patch')}.`);
  const next = !scanned
    ? ['Scan now: this server was never checked.']
    : behind
      ? [installOffered ? INSTALL : SCAN_FIRST]
      : s.restartPending
        ? [
            'A restart is pending, and this page has no restart for one server. A person restarts it in a window that suits the owner.',
          ]
        : ['No action is needed.'];
  return {
    facts: {
      kind: 'fleet row',
      name: clip(s.server),
      state: clip(state),
      rows_read: 1,
      servers_needing_fix: !scanned ? null : behind || s.restartPending > 0 ? 1 : 0,
      servers_fixed: 0,
      packages: [],
      not_on_any_server: [],
      for_a_person: person.map(clip),
    },
    reading: [
      { label: 'What', lines: what },
      { label: 'Next step', lines: next },
    ],
  };
}
