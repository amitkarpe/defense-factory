import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAMPLE_ADVISORY_CSV } from '../../../../../app/src/core/samplenotice.ts';
import { pastedName, PROSE_NAME, TABLE_NAME } from './pasted.ts';

const scenario = (name: string) =>
  readFileSync(new URL(`../../../../../lab/scenarios/${name}`, import.meta.url), 'utf8');

test('a pasted table keeps a table name; prose goes to the AI reader', () => {
  assert.equal(pastedName(SAMPLE_ADVISORY_CSV), TABLE_NAME, 'the built-in example');
  assert.equal(pastedName(scenario('lab-advisory.csv')), TABLE_NAME, 'a CSV');
  assert.equal(pastedName(scenario('lab-advisory.json')), TABLE_NAME, 'a JSON table');
  assert.equal(pastedName(scenario('vendor-notice.txt')), PROSE_NAME, 'a forwarded mail');
  assert.equal(pastedName('Please patch openssl, CVE-2025-15467, soon.'), PROSE_NAME, 'one sentence');
});
