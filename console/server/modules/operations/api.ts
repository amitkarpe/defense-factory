// What other modules may use of the Operations module: the sample log, which the sample fixes add to (MOCK only),
// and the requests of this server as log lines (what a person asked for and who decided it).
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import type { Reader } from '../../kernel/db.ts';
import { NAMES } from './commands.ts';
import { FIX_SAMPLE } from './fixes.ts';

/** MOCK: what earlier sample fixes recorded. A read of a notice asks it which fixes were handled before. */
export const sampleLog = FIX_SAMPLE.ledger;

interface RequestRow {
  id: string;
  action: string;
  asked_by: string;
  approved_by: string | null;
  label: string | null;
  state: string;
  asked_at: string;
  updated_at: string;
}

/** A notice fix has its own line in the sample log, and a notice, a mail and a memory import are not changes of a server. */
const OWN_LINE = /^operations\.(fix-|notice-|mail-|memory-)/;

const END: Record<string, string> = {
  asked: 'Waits for a second person.',
  approved: 'Running.',
  started: 'Running.',
  done: 'Done.',
  failed: 'Did not finish.',
  unknown: 'The result is not known.',
};

/**
 * MOCK: this server's requests as log lines, newest first: "Asked by Ben Tan. Approved by Mei Lin. Done." The words come
 * from the request itself (its name, the two people, its state): the result text of a request is never copied.
 */
export function requestLines(read: Reader, limit = 200): LedgerEntry[] {
  const rows = read.all<RequestRow>(
    'SELECT id, action, asked_by, approved_by, label, state, asked_at, updated_at FROM commands ORDER BY updated_at DESC LIMIT ?',
    limit * 2,
  );
  return rows
    .filter((r) => Object.hasOwn(NAMES, r.action) && !OWN_LINE.test(r.action))
    .slice(0, limit)
    .map((r) => {
      const by = r.approved_by ?? r.asked_by;
      const people =
        r.approved_by && r.approved_by !== r.asked_by
          ? `Asked by ${r.asked_by}. Approved by ${r.approved_by}.`
          : `Started by ${r.asked_by}.`;
      return {
        id: `request-${r.id}`,
        at: r.updated_at,
        kind: r.approved_by ? 'approved' : 'handled',
        mode: 'MOCK',
        who: by,
        what: NAMES[r.action],
        outcome: `${r.state === 'asked' ? `Asked by ${r.asked_by}.` : people} ${END[r.state] ?? ''}`.trim(),
        ...(r.approved_by ? { approval: r.label === 'TEST' ? ('TEST' as const) : ('HUMAN' as const) } : {}),
      };
    });
}
