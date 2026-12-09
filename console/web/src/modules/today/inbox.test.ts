// Goal AB (#618): the Today row for fixes that no longer hold.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stillSource } from './inbox.ts';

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
