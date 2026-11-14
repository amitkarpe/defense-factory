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

test('a paste whose first line names the columns keeps a table name, rows or none (#253)', () => {
  assert.equal(pastedName('cve,package,fixed_version\n'), TABLE_NAME, 'only the column names');
  assert.equal(
    pastedName('cve,package,fixed_version\nCVE-2023-38545,curl'),
    TABLE_NAME,
    'a row that is not complete: the table reader names what is missing',
  );
  assert.equal(
    pastedName('Product,Max Severity,Article,Details\nWindows,Critical,KB123,CVE-2025-1'),
    TABLE_NAME,
    'a Microsoft export names its own columns',
  );
  assert.equal(
    pastedName('{"cve": "CVE-2023-38545"'),
    TABLE_NAME,
    'a broken JSON object still belongs to the table reader',
  );
  assert.equal(
    pastedName('cve,package,severity\nCVE-2023-38545,curl,high'),
    TABLE_NAME,
    'a table with no fixed_version column: the table reader says which column is missing',
  );
  assert.equal(
    pastedName('Description\nPlease patch openssl on the lab servers, CVE-2025-15467.'),
    PROSE_NAME,
    'a prose heading that is also a column name is not a table',
  );
  assert.equal(pastedName('Name\nopenssl needs a patch'), PROSE_NAME, 'one known word is not enough');
  assert.equal(
    pastedName('Dear team, please patch\nopenssl today.'),
    PROSE_NAME,
    'comma prose is not a table',
  );
  assert.equal(
    pastedName('[EXTERNAL] please see the attached advisory'),
    PROSE_NAME,
    'a mail that starts with a bracket is still free text',
  );
});
