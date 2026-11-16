// The proof of a patch install on its Audit line (Goal 42, M3 slice 3.1: FUTURE row 56): what the old page's proof
// panel said, as detail fields. The fix's proof is the pattern (`proof.ts`).
import { patchOutcome, type PatchProof, type PatchState } from '../../../../../app/src/core/patching.ts';
import { plural } from '../../../../../app/src/core/plural.ts';

/** A count of one state, before or after, or "not read" for a server that has no state of that side. */
const stateCount = (s: PatchState | undefined, field: 'missing' | 'restartPending'): string =>
  s ? String(s[field]) : 'not read';

/**
 * One field for each server of the install (the servers before, the servers after, and the servers of a result, in
 * that order): its missing patches and restart-pending patches before and after, and what became of the install.
 */
function serverFields(p: PatchProof): { label: string; value: string }[] {
  const names = [
    ...new Set([
      ...p.before.map((s) => s.server),
      ...p.after.map((s) => s.server),
      ...p.results.map((r) => r.server),
    ]),
  ];
  return names.map((server) => {
    const before = p.before.find((s) => s.server === server);
    const after = p.after.find((s) => s.server === server);
    const result = p.results.find((r) => r.server === server);
    return {
      label: `Server ${server}`,
      value: [
        `Missing before ${stateCount(before, 'missing')}, after ${stateCount(after, 'missing')};`,
        `waiting for a restart before ${stateCount(before, 'restartPending')}, after ${stateCount(after, 'restartPending')}.`,
        `Result: ${result?.status ?? 'Not run'}.`,
      ].join(' '),
    };
  });
}

export function patchFields(p: PatchProof): { label: string; value: string }[] {
  return [
    { label: 'Proof', value: patchOutcome(p) },
    {
      label: 'Restart',
      value: p.restart
        ? 'The servers were allowed to restart after the install.'
        : 'The servers were not allowed to restart.',
    },
    { label: 'Patches', value: `${plural(p.patches, 'patch')} in the approved set` },
    ...serverFields(p),
    ...(p.approver ? [{ label: 'Approved by', value: p.approver }] : []),
  ];
}
