// The proof of an image replace or a roll-back, and of a made image, on their Audit lines (Goal 42, M3 slice 3.3:
// FUTURE row 58): what the old card's proof panel said, as detail fields. The fix's proof is the pattern (`proof.ts`),
// and a patch install's is its own file (`proof-patch.ts`).
import { BASE, imageOutcome, type ImageMade, type ImageProof } from '../../../../../app/src/core/images.ts';
import type { PatchState } from '../../../../../app/src/core/patching.ts';

/** An image as the old proof page named it: "Base image", its own name, or "?" when the log has none. */
const shownImage = (image: string | undefined): string =>
  !image ? '?' : image === BASE ? 'Base image' : image;

/** A count of one state, before or after, or "not read" for a server that has no state of that side. */
const count = (s: PatchState | undefined, field: 'missing' | 'restartPending'): string =>
  s ? String(s[field]) : 'not read';

/**
 * One field for each server of the change (the servers before, the servers after, and the servers of a result, in that
 * order): the image and the patch state before and after, and what became of the change.
 */
function serverFields(p: ImageProof): { label: string; value: string }[] {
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
    // The result says the image a server left or went to when the proof holds no state of that side.
    const from = before?.image ?? result?.from;
    const to = after?.image ?? result?.to;
    return {
      label: `Server ${server}`,
      value: [
        `Image before ${shownImage(from)}, after ${shownImage(to)};`,
        `missing before ${count(before?.patch, 'missing')}, after ${count(after?.patch, 'missing')};`,
        `waiting for a restart before ${count(before?.patch, 'restartPending')}, after ${count(after?.patch, 'restartPending')}.`,
        `Result: ${result?.status ?? 'Not run'}.`,
      ].join(' '),
    };
  });
}

/**
 * The fields of an image replace or a roll-back: how it ended (the kind's own words), the approved image (on a
 * roll-back: the image the servers went back to), one field for each server, and the approver.
 */
export function imageFields(p: ImageProof): { label: string; value: string }[] {
  return [
    { label: 'Proof', value: imageOutcome(p) },
    { label: p.kind === 'replace' ? 'Approved image' : 'Back to', value: shownImage(p.image) },
    ...serverFields(p),
    ...(p.approver ? [{ label: 'Approved by', value: p.approver }] : []),
  ];
}

/**
 * The fields of a made image: the image, whether it is available, whether the builder is online again, and the time it
 * ended. The old card said the same in its own note ("Image … is ready, in N minutes. … is online again."). `when`
 * writes the time, as the drawer writes its times; a page module may not import the kernel's time by its own file.
 */
export function madeFields(
  m: ImageMade,
  when: (iso: string) => string = (iso) => iso,
): { label: string; value: string }[] {
  return [
    { label: 'Image', value: shownImage(m.image) },
    { label: 'Available', value: m.ok ? 'Yes' : 'No' },
    { label: 'Builder online again', value: m.online ? 'Yes' : 'No' },
    { label: 'Finished', value: when(m.finishedAt) },
  ];
}
