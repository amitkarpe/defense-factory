import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { xlsxToCsv } from '../../../../../app/src/core/xlsx.ts';
import { fileAsNotice } from './files.ts';

const sample = readFileSync(
  new URL('../../../../../lab/scenarios/vulnerability-sheet.xlsx', import.meta.url),
);
const bytes = sample.buffer.slice(sample.byteOffset, sample.byteOffset + sample.byteLength) as ArrayBuffer;

test('an Excel file chosen in the drawer becomes the CSV text the old page sent', async () => {
  const chosen = await fileAsNotice(new File([sample], 'vulnerability-sheet.xlsx'));
  assert.equal(chosen.name, 'vulnerability-sheet.xlsx');
  assert.equal(chosen.text, await xlsxToCsv(bytes));
  assert.match(chosen.text, /^CVE,Package,Fixed version,Severity,Title$/m);
  assert.match(chosen.text, /CVE-2025-15467,openssl,3\.2\.2-1\.amzn2023\.0\.4/);
});

test('a text file chosen in the drawer keeps its own text', async () => {
  const text = 'cve,package,fixed_version\nCVE-2023-38545,curl,8.4.0\n';
  assert.deepEqual(await fileAsNotice(new File([text], 'notice.csv')), {
    name: 'notice.csv',
    text,
  });
});

test('an Excel file over 1 MB is refused before its bytes are read', async () => {
  let read = false;
  const big = {
    name: 'big.xlsx',
    size: 1024 * 1024 + 1,
    text: async () => '',
    arrayBuffer: async () => {
      read = true;
      return new ArrayBuffer(0);
    },
  };
  await assert.rejects(fileAsNotice(big), /larger than 1 MB/);
  assert.equal(read, false);
});
