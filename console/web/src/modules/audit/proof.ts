// The proof of a fix on its Audit line (Goal 41, M2): what the old page's proof page said, as detail fields. The lab
// tests read these, so the console keeps every check of the old proof page (docs/foundation/G41.md, decision 3).
import { summarize, type Approval, type Proof } from '../../../../../app/src/core/ledger.ts';
import { span } from '../../../../../app/src/core/critical.ts';

export const TEST_WORDS = 'Test approval by agent. Not a human approval.';

/** "Test approval by agent. Not a human approval." for a test approval, as the old proof page said; HUMAN as it is. */
export const approvalWords = (a: Approval): string => (a === 'TEST' ? TEST_WORDS : a);

/**
 * One field for each server of a fix, in the plan's order (Goal 42, M2 slice 2.1: FUTURE row 49): "Changed and
 * checked" for a fixed server, "Did not complete" with the reason for a stopped one, and "Not touched" for a server
 * of the plan that has no result.
 */
function serverChanges(p: Proof): { label: string; value: string }[] {
  const servers = [
    ...new Set([...(p.plan.targets ?? []).map((t) => t.server), ...p.results.map((r) => r.server)]),
  ];
  return servers.map((server) => {
    const said = p.results
      .filter((r) => r.server === server)
      .map((r) => {
        if (r.status === 'fixed') return 'Changed and checked';
        if (r.status === 'not-started') return 'Not touched';
        const reason = r.note.replace(/[. ]+$/, '');
        return `Did not complete${reason ? `: ${reason}` : ''}`;
      });
    return { label: `What changed on ${server}`, value: [...new Set(said)].join('. ') || 'Not touched' };
  });
}

export function proofFields(p: Proof): { label: string; value: string }[] {
  const sum = summarize(p.results);
  const plural = sum.total === 1 ? '' : 's';
  const undone = (p.undo ?? []).filter((u) => u.state !== 'offered');
  return [
    { label: 'Proof', value: `${sum.fixed} of ${sum.total} server${plural} fixed and checked again.` },
    { label: 'Advisory', value: p.plan.files.join(', ') },
    ...serverChanges(p),
    ...(p.approver
      ? [{ label: p.secondApprover ? 'First approval' : 'Approved by', value: p.approver }]
      : []),
    ...(p.secondApprover
      ? [{ label: p.mode === 'LAB' ? 'Management approval' : 'Second approval', value: p.secondApprover }]
      : []),
    ...(p.doer ? [{ label: 'Done by', value: p.doer }] : []),
    ...(p.reviewer ? [{ label: 'Checked by', value: p.reviewer }] : []),
    ...(p.critical
      ? [
          {
            label: 'Critical',
            // A signed-out reader gets no "why" (the server's reader proof), so the clock stands alone.
            value: [
              ...p.critical.why,
              `This fix was finished ${span(Date.parse(p.finishedAt) - Date.parse(p.critical.receivedAt))} after the notice arrived. The limit is 7 days.`,
            ].join(' '),
          },
        ]
      : []),
    ...(p.summary ? [{ label: 'AI agent', value: `🤖 ${p.summary}` }] : []),
    ...(p.scanner ? [{ label: 'Second check', value: p.scanner.note }] : []),
    ...sum.open.map((o, i) => ({ label: `Not fixed ${i + 1}`, value: o })),
    ...undone.map((u, i) => ({ label: `Roll-back ${i + 1}`, value: `${u.server}: ${u.pkg}. ${u.note}` })),
  ];
}
