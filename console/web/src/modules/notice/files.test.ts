// Rule (Issue #494, item 1): a picked .xlsm file is refused, and the line says the file is not read because it can hold
// macros. The line a person sees in the drawer is "<name>: <this sentence>" (console/web/src/modules/notice/ReadNotice.tsx).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileAsNotice } from './files.ts';

/** A picked file that records whether anything of it was read. */
const picked = (name: string, read: () => void) => ({
  name,
  size: 1024,
  arrayBuffer: async () => {
    read();
    return new ArrayBuffer(0);
  },
  text: async () => {
    read();
    return 'a cell';
  },
});

test('an .xlsm file is not read, and the line says it can hold macros', async () => {
  for (const name of ['report.xlsm', 'Report.XLSM']) {
    let read = false;
    await assert.rejects(
      () => fileAsNotice(picked(name, () => (read = true))),
      {
        message: '.xlsm files are not read because they can hold macros. Save it as .xlsx and pick it again.',
      },
      name,
    );
    assert.equal(read, false, `${name} must not be read at all`);
  }
});

test('a text file is still read as it is', async () => {
  assert.deepEqual(await fileAsNotice(picked('report.csv', () => {})), {
    name: 'report.csv',
    text: 'a cell',
  });
});
