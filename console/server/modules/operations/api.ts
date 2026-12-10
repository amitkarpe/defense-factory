// What other modules may use of the Operations module: the sample log, which the sample fixes add to (MOCK only),
// and the requests of this server as log lines (what a person asked for and who decided it).
import { NO_APPROVAL, type EntryKind, type LedgerEntry } from '../../../../app/src/core/ledger.ts';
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

/** Each change of a server, as the kind of line its own run writes: the filters and the Overview count by kind. Any other request has no line here. */
const KIND: Record<string, EntryKind> = {
  'operations.patch-scan': 'patch-scan',
  'operations.patch-install': 'patched',
  'operations.image-make': 'image-made',
  'operations.image-replace': 'image-replace',
  'operations.image-rollback': 'image-rollback',
  'operations.image-delete': 'image-deleted',
  'operations.rule-check': 'rule-check',
  'operations.rule-fix': 'rule-fix',
  'operations.cost-check': 'cost-check',
  'operations.cost-tidy': 'tidied',
  'operations.container-check': 'container-check',
  'operations.container-rebuild': 'container-fix',
  'operations.container-propose': 'container-proposal',
  'operations.function-check': 'function-check',
  'operations.function-fix': 'function-fix',
  'operations.shield-apply': 'shielded',
  'operations.shield-undo': 'unshielded',
};

/** "done" is the journal's word for the job being handed over: the work is followed on its own page, so the line does not claim more. */
const END: Record<string, string> = {
  asked: 'Waits for a second person.',
  approved: 'Started on the sample data. No real server changes.',
  started: 'Started on the sample data. No real server changes.',
  done: 'Started on the sample data. No real server changes.',
  failed: 'Did not finish.',
  unknown: 'The result is not known.',
};

/**
 * MOCK: this server's requests as log lines, newest first: "Asked by Ben Tan. Approved by Mei Lin. Done." The words come
 * from the request itself (its name, the two people, its state): the result text of a request is never copied.
 */
export function requestLines(read: Reader, limit = 200): LedgerEntry[] {
  // The action filter is in the query, so unrelated requests never push eligible history out of the limit.
  const actions = Object.keys(KIND);
  const rows = read.all<RequestRow>(
    `SELECT id, action, asked_by, approved_by, label, state, asked_at, updated_at FROM commands WHERE action IN (${actions.map(() => '?').join(',')}) ORDER BY updated_at DESC LIMIT ?`,
    ...actions,
    limit,
  );
  return rows.map((r) => {
    const by = r.approved_by ?? r.asked_by;
    const people =
      r.approved_by && r.approved_by !== r.asked_by
        ? `Asked by ${r.asked_by}. Approved by ${r.approved_by}.`
        : `Started by ${r.asked_by}.`;
    return {
      id: `request-${r.id}`,
      at: r.updated_at,
      // A request that still waits is the first approval of a fix: nothing has run, so it is not counted as a run.
      kind: r.state === 'asked' ? 'approved-1' : KIND[r.action],
      mode: 'MOCK',
      who: by,
      ...(r.approved_by && r.approved_by !== r.asked_by ? { askedBy: r.asked_by } : {}),
      what: NAMES[r.action],
      outcome: `${r.state === 'asked' ? `Asked by ${r.asked_by}.` : people} ${END[r.state] ?? ''}`.trim(),
      ...(r.approved_by && !NO_APPROVAL.has(KIND[r.action])
        ? { approval: r.label === 'TEST' ? ('TEST' as const) : ('HUMAN' as const) }
        : {}),
    };
  });
}
