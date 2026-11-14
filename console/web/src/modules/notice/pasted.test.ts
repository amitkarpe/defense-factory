import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAMPLE_ADVISORY_CSV } from '../../../../../app/src/core/samplenotice.ts';
import { namesColumns, pastedName, PROSE_NAME, TABLE_NAME } from './pasted.ts';

const scenario = (name: string) =>
  readFileSync(new URL(`../../../../../lab/scenarios/${name}`, import.meta.url), 'utf8');

test('a pasted table keeps a table name; prose goes to the AI reader', () => {
  assert.equal(pastedName(SAMPLE_ADVISORY_CSV), TABLE_NAME, 'the built-in example');
  assert.equal(pastedName(scenario('lab-advisory.csv')), TABLE_NAME, 'a CSV');
  assert.equal(pastedName(scenario('lab-advisory.json')), TABLE_NAME, 'a JSON table');
  assert.equal(pastedName(scenario('vendor-notice.txt')), PROSE_NAME, 'a forwarded mail');
  assert.equal(pastedName('Please patch openssl, CVE-2025-15467, soon.'), PROSE_NAME, 'one sentence');
});

test('a table whose columns the reader could not use is still a table (#253, finding 2)', () => {
  // The validator's paste: a CSV whose first line names the columns, with no fixed version. Before, it went to the
  // AI reader ("free text … not set up") while MOCK read it as pasted.csv and said which column was missing.
  const noFixed = 'cve,package,installed_version,severity\nCVE-2025-15467,openssl,3.0.8,high';
  assert.equal(pastedName(noFixed), TABLE_NAME);
  assert.equal(pastedName('CVE ID, Package, Fixed Version\nCVE-2025-15467,openssl,3.0.9'), TABLE_NAME);
  assert.equal(
    pastedName('Product, Max Severity, Article, Details\nWindows, Critical, KB123, CVE-2025-15467'),
    TABLE_NAME,
    'a Microsoft security update export',
  );
  assert.equal(pastedName('cve,package\nCVE-2025-15467,openssl'), TABLE_NAME, 'two columns');
});

test('a prose line is never a table: it has a sentence, a CVE number or an empty cell', () => {
  for (const prose of [
    'Please patch openssl, CVE-2025-15467, soon.',
    'Hi team,\nWe need to patch openssl this week.',
    'Hi team, we need to patch docker. Please do it today.',
    'From: security-team@vendor.example',
    'Please patch everything below, it is urgent.',
  ])
    assert.equal(pastedName(prose), PROSE_NAME, prose);
  // One column is not a table: there is nothing to name.
  assert.equal(namesColumns('Notes on the November patch round'), false);
  // A header that runs into a sentence is not a header.
  assert.equal(namesColumns('cve, package, fix this before the audit please, severity'), false);
});

test('every text scenario stays free text, and every table scenario stays a table', () => {
  const folder = '../../../../../lab/scenarios/';
  for (const name of [
    'docker-notice.txt',
    'vendor-notice.txt',
    'self-managed-notice.txt',
    'mongodb-notice.txt',
  ])
    assert.equal(pastedName(scenario(name)), PROSE_NAME, name);
  for (const name of ['lab-advisory.csv', 'lab-advisory.json', 'critical-notice.csv', 'alas-curl-notice.csv'])
    assert.equal(pastedName(scenario(name)), TABLE_NAME, name);
});
