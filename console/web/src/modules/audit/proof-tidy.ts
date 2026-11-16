// The proof of a tidy-up on its Audit line (Goal 42, M3 slice 3.4: FUTURE row 59): what the old cost card's proof panel
// said, as detail fields. The fix's proof is the pattern (`proof.ts`).
import { saved, usd, type TidyProof, type TidyResult } from '../../../../../app/src/core/costs.ts';

/** One row: the leftover's kind and name, and whether it was deleted. */
const rowValue = (r: TidyResult): string => `${r.kind} ${r.name}: ${r.status}.`;

/**
 * The fields of a tidy-up's proof: one field for each approved leftover with its kind, its name and what became of it,
 * how many the read-back still holds, the money saved each month (the same number the line states), and the approver.
 */
export function tidyFields(p: TidyProof): { label: string; value: string }[] {
  return [
    ...p.results.map((r, i) => ({ label: `Leftover ${i + 1}`, value: rowValue(r) })),
    { label: 'Read back', value: `Still there after the read-back: ${p.left}` },
    { label: 'Saves', value: `Saves up to ${usd(saved(p))} a month` },
    ...(p.approver ? [{ label: 'Approved by', value: p.approver }] : []),
  ];
}
