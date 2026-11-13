// The values of one filter as one text (values.ts): what is joined comes back the same, whatever is in it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinValues, splitValues } from './values.ts';

test('plain values are joined with a comma, as before', () => {
  assert.equal(joinValues(['scan', 'patch']), 'scan,patch');
  assert.deepEqual(splitValues('scan,patch'), ['scan', 'patch']);
  assert.deepEqual(splitValues('scan'), ['scan']);
  assert.deepEqual(splitValues(''), [''], 'no value is one empty value: the server refuses it');
  assert.deepEqual(splitValues('a,,b'), ['a', '', 'b']);
});

test('a comma or a backslash inside a value does not split it', () => {
  const name = 'Defense Factory, by itself';
  assert.equal(joinValues([name, 'Ben Tan']), 'Defense Factory\\, by itself,Ben Tan');
  assert.deepEqual(splitValues('Defense Factory\\, by itself,Ben Tan'), [name, 'Ben Tan']);
  assert.deepEqual(splitValues(joinValues(['a\\', ',b', '\\,', 'c\\\\,d'])), ['a\\', ',b', '\\,', 'c\\\\,d']);
  // A backslash at the very end has nothing to guard. It stays.
  assert.deepEqual(splitValues('a\\'), ['a\\']);
});

test('1,000 seeded lists of values come back as they were', () => {
  let seed = 20261113;
  const next = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const letters = ['a', 'B', ' ', ',', '\\', 'é', '-', '9'];
  for (let round = 0; round < 1000; round += 1) {
    const values = Array.from({ length: 1 + next(4) }, () =>
      Array.from({ length: 1 + next(6) }, () => letters[next(letters.length)]).join(''),
    );
    assert.deepEqual(splitValues(joinValues(values)), values, JSON.stringify(values));
  }
});
