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
  assert.equal(pastedName('[EXTERNAL] Please patch curl.'), PROSE_NAME, 'a mail subject in brackets');
});

test('a table with no valid row keeps its table name, so the bridge names its problem and spends no tokens', () => {
  assert.equal(pastedName('[]'), TABLE_NAME, 'an empty JSON list');
  assert.equal(pastedName('cve,package,fixed_version\n'), TABLE_NAME, 'only the column names');
  assert.equal(
    pastedName('cve,package,fixed_version\nCVE-2023-38545,curl,\n'),
    TABLE_NAME,
    'no fixed version',
  );
});
