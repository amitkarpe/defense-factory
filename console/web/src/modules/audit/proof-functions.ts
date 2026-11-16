// The proof of a function fix on its Audit line (Goal 42, M3 slice 3.6: FUTURE row 61): what the old function card's
// proof panel said, library by library, as detail fields. The fix's proof is the pattern (`proof.ts`).
import {
  resultWord,
  type FixResult,
  type FnProof,
  type FunctionProof,
  type LibRow,
  type RuntimeRow,
} from '../../../../../app/src/core/functions.ts';

/** The library rows that a drawer draws: a very long proof stops at 50 and says how many are left (no scrolling list). */
const MAX_ROWS = 50;

/** A version as the old table wrote it: the log names no version in a column that it leaves empty ("-"). */
const version = (v: string): string => v || 'none';

/** The runtime's state as the old proof panel said it. */
const RUNTIME_WORD: Record<RuntimeRow['state'], string> = {
  fixed: 'the runtime is fixed',
  'not-fixed': 'the runtime is not fixed',
  unread: 'the runtime is not read',
};

/** One function's runtime row: what it was, what AWS says now, what the function itself says, and its state. */
const runtimeValue = (r: RuntimeRow | undefined): string =>
  r
    ? `runtime was ${version(r.was)}, AWS says ${version(r.now)}, the function says it runs Python ${version(r.inside)}; ${RUNTIME_WORD[r.state]}`
    : 'no runtime change';

/** One library: what it was, what it is now, what the function says, both sources' fixed version, and its state. */
const rowValue = (r: LibRow): string =>
  `${r.name}: was ${version(r.was)}, now ${version(r.now)}, the function says ${version(r.inside)}; ` +
  `Trivy fixed in ${version(r.trivy)}, OSV fixed in ${version(r.osv)}; ${r.state}.`;

/** One function: its result, the runtime, the scan and the run, whether OSV judged every library, and what is left. */
const functionValue = (f: FnProof, result: FixResult | undefined): string =>
  `Result ${result ? resultWord(result, f) : 'not run'}; ${runtimeValue(f.runtime)}; ` +
  `scanned: ${f.scanned ? 'Yes' : 'No'}; run: ${f.invoked ? 'Yes' : 'No'}; ` +
  `libraries judged: ${f.osvOk ? 'Yes' : 'No'}; known vulnerabilities left ${f.left}.`;

/**
 * The fields of a function fix's proof: the approver (as the old panel's first line), one field for each function (its
 * result, its runtime's state, whether it was scanned and run, whether OSV judged every library, and how many known
 * vulnerabilities are left), and one field for each library (its version before and after, what the function says it
 * runs, the version that Trivy and OSV name, and its state). A list longer than 50 library rows stops at the 50th and
 * says how many are left.
 */
export function functionsFields(p: FunctionProof): { label: string; value: string }[] {
  const fields: { label: string; value: string }[] = p.approver
    ? [{ label: 'Approved by', value: p.approver }]
    : [];
  const total = p.functions.reduce((n, f) => n + f.libs.length, 0);
  let shown = 0;
  for (const f of p.functions) {
    // A function whose rows are all past the cap is not drawn: a header with no row under it would hide the count.
    if (shown === MAX_ROWS) break;
    fields.push({
      label: `Function ${f.name}`,
      value: functionValue(
        f,
        p.results.find((r) => r.name === f.name),
      ),
    });
    for (const r of f.libs) {
      if (shown === MAX_ROWS) break;
      fields.push({ label: `Library ${++shown}`, value: rowValue(r) });
    }
  }
  if (total > shown)
    fields.push({
      label: 'More rows',
      value: `${total - shown} more ${total - shown === 1 ? 'row' : 'rows'}`,
    });
  return fields;
}
