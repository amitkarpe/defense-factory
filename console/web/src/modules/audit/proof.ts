// The proof of a fix on its Audit line (Goal 41, M2): what the old page's proof page said, as detail fields. The lab
// tests read these, so the console keeps every check of the old proof page (docs/foundation/G41.md, decision 3).
import { summarize, type Approval, type Proof, type Undo } from '../../../../../app/src/core/ledger.ts';
import { batchLines } from '../../../../../app/src/core/batches.ts';
import { span } from '../../../../../app/src/core/critical.ts';
import { STILL_LABEL } from '../../../../../app/src/core/still.ts';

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

/**
 * One roll-back as the old proof page wrote it (Goal 42, slice 2.2): an offer says what it would take back, in the old
 * page's words ("the whole server back to the disk snapshot taken before the fix (...); the server restarts once");
 * a roll-back that was tried says what became of it.
 */
function undoValue(u: Undo): string {
  if (u.state !== 'offered') return `${u.server}: ${u.pkg}. ${u.note}`;
  const back = [...new Set(u.packages.map((k) => `${k.name} back to ${k.from}`))].join(', ');
  if (!back) return `${u.server}: ${u.pkg}`;
  return u.how === 'snapshot'
    ? `${u.server}: the whole server back to the disk snapshot taken before the fix (${back}); the server restarts once`
    : `${u.server}: ${back}`;
}

/**
 * The batches of a fix over several servers, in the old proof page's words (Goal 42, M3 slice 3.7: FUTURE row 63):
 * "Batch 1" with each server and its result, "Fixed, healthy" or, in a batch that failed its health check, which
 * server was sick; then one field that says there was a health check after each batch. A fix in one batch has none.
 */
function batchFields(p: Proof): { label: string; value: string }[] {
  if (!p.batches || p.batches.length < 2) return [];
  return [
    ...p.batches.map((b, i) => ({
      label: `Batch ${i + 1}`,
      value: batchLines(b)
        .map((l) => `${l.servers.join(', ')}: ${l.label}.`)
        .join(' '),
    })),
    { label: 'Health check', value: 'After each batch.' },
  ];
}

/** Goal W (#612): the newest "does it still hold?" check. It is a read of the servers, never a promise: "Holds" is said only when every server was read. */
function stillFields(p: Proof): { label: string; value: string }[] {
  const s = p.still;
  // Shaped by the bridge; a line that is not shaped like a check shows nothing, rather than breaking the page.
  if (!s || !Array.isArray(s.rows) || !STILL_LABEL[s.state] || Number.isNaN(Date.parse(s.at))) return [];
  const day = new Date(Date.parse(s.at) + 8 * 3600_000).toISOString().slice(0, 10);
  return [
    {
      label: 'Does it still hold?',
      value: `${STILL_LABEL[s.state]}. Checked ${day} (SGT)${s.by ? ` by ${s.by}` : ''}. Read only: nothing was changed.`,
    },
    ...s.rows
      .filter((r) => r.state !== 'holds')
      .map((r, i) => ({ label: `Check ${i + 1}`, value: `${r.server}: ${STILL_LABEL[r.state]}. ${r.fact}` })),
  ];
}

export function proofFields(p: Proof): { label: string; value: string }[] {
  const sum = summarize(p.results);
  const plural = sum.total === 1 ? '' : 's';
  return [
    { label: 'Proof', value: `${sum.fixed} of ${sum.total} server${plural} fixed and checked again.` },
    { label: 'Advisory', value: p.plan.files.join(', ') },
    ...batchFields(p),
    ...serverChanges(p),
    // Goal O, milestone 3: what the tool said about each group when it was recorded, not what it would say today.
    ...(p.calls ?? []).map((c, i) => ({ label: `Call when recorded ${i + 1}`, value: c })),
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
    ...stillFields(p),
    ...sum.open.map((o, i) => ({ label: `Not fixed ${i + 1}`, value: o })),
    ...(p.undo ?? []).map((u, i) => ({ label: `Roll-back ${i + 1}`, value: undoValue(u) })),
  ];
}
