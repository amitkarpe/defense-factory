// The proof of a shield on its Audit line (Goal Y, #619). A shield is a stop-gap, not a fix: the fields say what was stopped or removed, what the
// read-back said, and whether it can be undone. No account number and no resource identifier is shown.
import { ruleText, type ShieldProof } from '../../../../../app/src/core/shield.ts';
import type { LedgerEntry } from '../../../../../app/src/core/ledger.ts';

const UNDO: Record<ShieldProof['undo']['state'], string> = {
  offered: 'Can be undone: select this line and choose "Undo the shield"',
  done: 'Undone',
  failed: 'The undo did not finish, or there was nothing to undo',
  unknown: 'The undo gave no clear answer: a person looks at the server',
};

export function shieldFields(p: ShieldProof): { label: string; value: string }[] {
  return [
    { label: 'This is', value: 'A shield, not a fix. The flaw is still in the package.' },
    ...p.steps.map((s, i) => ({
      label: `Step ${i + 1}`,
      value: `${s.what}: ${s.status}. Before: ${s.before}. After: ${s.after}.`,
    })),
    ...(p.rule
      ? [
          {
            label: 'Rule as it was written',
            value: `${ruleText(p.rule)}${p.rule.description ? ` (${p.rule.description})` : ''}, group ${p.rule.groupName}`,
          },
        ]
      : []),
    {
      label: 'No listener left',
      value:
        p.listenerGone === null
          ? 'Not read'
          : p.listenerGone
            ? 'Yes, the socket table agrees'
            : 'No: a listener is still there',
    },
    { label: 'Looked at first', value: `The change was read, with nothing changed, at ${p.dryRunAt}` },
    { label: 'Undo', value: `${UNDO[p.undo.state]}${p.undo.note ? `. ${p.undo.note}` : ''}` },
    { label: 'Approved by', value: p.approver },
    { label: 'Done by', value: p.doer },
    { label: 'Checked by', value: p.reviewer },
  ];
}

/** An undo is offered for a shield made on this Mac that changed something and was not undone. A line from another Mac is evidence only. */
export function shieldUndoOffered(e: Pick<LedgerEntry, 'kind' | 'imported' | 'shield'>): boolean {
  const u = e.shield?.undo.state;
  return (
    !e.imported &&
    e.kind === 'shielded' &&
    (u === 'offered' || (u === 'failed' && !!e.shield?.steps.some((s) => s.status === 'done')))
  );
}
