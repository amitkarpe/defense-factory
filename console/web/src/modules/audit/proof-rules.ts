// The proof of a rule fix on its Audit line (Goal 42, M3 slice 3.2: FUTURE row 57): the old card's proof panel, as
// detail fields. The fix's proof is the pattern (`proof.ts`), and a patch install's is its own file (`proof-patch.ts`).
import { ruleOutcome, type RuleProof, type RuleRow } from '../../../../../app/src/core/rules.ts';
import { plural } from '../../../../../app/src/core/plural.ts';

/**
 * The words of a finding's state in the new check: PASS and FAIL are the check's own words. A finding the new check does
 * not list is not proof, and one it lists for a person is not proof either (cycle 8, F1 and F6).
 */
const afterWords = (a: RuleRow['after']): string =>
  a === 'gone' ? 'not seen in the new check' : a === 'manual' ? 'MANUAL, a person looks' : a;

/** One row: the finding, the resource, PASS or FAIL before and after, and whether it was picked for a fix. */
const rowValue = (r: RuleRow): string =>
  `${r.title} (${r.rule}) on ${r.resource}: FAIL before, ${afterWords(r.after)} after.${r.picked ? ' Picked for a fix.' : ''}`;

/**
 * The fields of a rule fix's proof: the note of the job (the fixes made and that Prowler checked again), one field for
 * each finding of the proof with PASS or FAIL before and after, how many rows were picked for a fix, and the approver.
 * The rows are the ones the log holds, in their own order: the picked rows first.
 */
export function rulesFields(p: RuleProof): { label: string; value: string }[] {
  const picked = p.rows.filter((r) => r.picked).length;
  return [
    { label: 'Proof', value: ruleOutcome(p) },
    ...p.rows.map((r, i) => ({ label: `Finding ${i + 1}`, value: rowValue(r) })),
    ...(p.rows.length
      ? [{ label: 'Picked', value: `${picked} of ${plural(p.rows.length, 'finding')} picked for a fix` }]
      : []),
    ...(p.approver ? [{ label: 'Approved by', value: p.approver }] : []),
  ];
}
