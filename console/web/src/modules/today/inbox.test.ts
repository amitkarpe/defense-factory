// Goal AB (#618): the Today row for fixes that no longer hold.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueSources, stillSource } from './inbox.ts';

const still = (gone: number) => ({
  still: { total: 3, holds: 3 - gone, gone, notChecked: 0, unchecked: 0, newest: '' },
});

test('a fix that no longer holds gets a Today row; none gone, or no answer, gets none', () => {
  assert.equal(stillSource(null), null);
  assert.equal(stillSource(still(0)), null);
  const one = stillSource(still(1))!;
  assert.equal(one.title, 'Fixes that no longer hold');
  assert.equal(one.badge.tone, 'danger');
  assert.match(one.text, /^1 proof of a fix .* was read again .* Look at it in the Audit\.$/);
  assert.match(stillSource(still(2))!.text, /^2 proofs .* were read again .* Look at them in the Audit\.$/);
});

test('Goal AA: each open critical notice is a row, in the order given, red when over and amber under 24 hours', () => {
  const due = (state: 'overdue' | 'soon' | 'open', from = '') => ({
    dropId: 'd 1',
    file: 'a.eml',
    reply: '23 hours left',
    fix: '4 days left',
    state,
    from,
  });
  assert.deepEqual(dueSources(null), []);
  assert.deepEqual(dueSources({ due: [] }), []);
  const rows = dueSources({
    due: [due('overdue'), due('soon', "Counted from the mail's own date, 7 Dec 2026."), due('open')],
  });
  assert.deepEqual(
    rows.map((r) => [r.badge.text, r.badge.tone]),
    [
      ['Overdue', 'danger'],
      ['Under 24 hours', 'warn'],
      ['Open', 'info'],
    ],
  );
  assert.equal(
    rows[1].text,
    "Reply: 23 hours left. Fix: 4 days left. Counted from the mail's own date, 7 Dec 2026.",
  );
  assert.equal(rows[0].to, '/notice/reply?drop=d%201&file=a.eml');
});
