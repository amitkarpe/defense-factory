// The proof of a container rebuild on its Audit line (Goal 42, M3 slice 3.5: FUTURE row 61): what the old container
// card's proof panel said, library by library, as detail fields. The fix's proof is the pattern (`proof.ts`).
import type {
  ContainerProof,
  ImageProof,
  PackageRow,
  RebuildResult,
} from '../../../../../app/src/core/containers.ts';

/** The library rows that a drawer draws: a very long proof stops at 50 and says how many are left (no scrolling list). */
const MAX_ROWS = 50;

/** A version as the old table wrote it: the log names no version in a column that it leaves empty ("-"). */
const version = (v: string): string => v || 'none';

/** One image: its tag (on the label), its new tag, what became of it, whether Trivy read it, and the counts. */
const imageValue = (i: ImageProof, result: RebuildResult | undefined): string =>
  `New tag ${i.newTag}; result ${result?.status ?? 'not run'}; scanned: ${i.scanned ? 'Yes' : 'No'}; ` +
  `known vulnerabilities before ${i.before}, after ${i.after}.`;

/** One library: what it was, what it is now, the version that each source fixes it in, and its state. */
const rowValue = (r: PackageRow): string =>
  `${r.name}: was ${version(r.was)}, now ${version(r.now)}; ` +
  `Trivy ${version(r.trivy)}, advisories ${version(r.alas)}; ${r.state}.`;

/**
 * The fields of a container rebuild's proof: the approver (as the old panel's first line), one field for each image (its
 * tag, its new tag, its result, whether it was scanned, and the known vulnerabilities before and after), and one field
 * for each library (its version before and after, the version that Trivy and the Amazon Linux advisories name, and its
 * state). A list longer than 50 library rows stops at the 50th and says how many are left.
 */
export function containersFields(p: ContainerProof): { label: string; value: string }[] {
  const fields: { label: string; value: string }[] = p.approver
    ? [{ label: 'Approved by', value: p.approver }]
    : [];
  const total = p.images.reduce((n, i) => n + i.rows.length, 0);
  let shown = 0;
  for (const i of p.images) {
    // An image whose rows are all past the cap is not drawn: a header with no row under it would hide the count.
    if (shown === MAX_ROWS) break;
    fields.push({
      label: `Image ${i.tag}`,
      value: imageValue(
        i,
        p.results.find((r) => r.tag === i.tag),
      ),
    });
    for (const r of i.rows) {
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
