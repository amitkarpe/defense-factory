// Rule (Issue #494, item 1): a picked .xlsm file is refused, and the line says the file is not read because it can hold
// macros. The line a person sees in the drawer is "<name>: <this sentence>" (console/web/src/modules/notice/ReadNotice.tsx).
// Rule (Issue #494, item 2): the chips of the files chosen in the drawer follow the files at once. A file that is picked
// again replaces its chip, and a file that is removed takes its chip away; a reload is never needed to see either.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addChosen, fileAsNotice, withoutChosen } from './files.ts';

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

/** A file as the drawer keeps it: its name, and the text that its name stands for. */
const chosen = (name: string, text: string) => ({ name, text });

test('a file that is picked again replaces its chip, in its own place', () => {
  const before = [chosen('first.csv', 'the old text'), chosen('second.csv', 'second')];
  // The same name, picked again: one chip for it, holding the new text, and the other chips keep their order.
  assert.deepEqual(addChosen(before, [chosen('first.csv', 'the new text')]), [
    chosen('first.csv', 'the new text'),
    chosen('second.csv', 'second'),
  ]);
  // A name that is not there yet joins the files chosen, in the order it was picked.
  assert.deepEqual(addChosen(before, [chosen('third.csv', 'third')]), [
    ...before,
    chosen('third.csv', 'third'),
  ]);
  // Nothing is picked: the chips stay as they are.
  assert.deepEqual(addChosen(before, []), before);
});

test('a removed file takes its chip away at once, and the others stay', () => {
  const before = [chosen('first.csv', 'first'), chosen('second.csv', 'second'), chosen('third.csv', 'third')];
  assert.deepEqual(withoutChosen(before, 1), [chosen('first.csv', 'first'), chosen('third.csv', 'third')]);
  assert.deepEqual(withoutChosen([chosen('first.csv', 'first')], 0), []);
  // The list that was read is not changed under it: a read may be reading it.
  assert.equal(before.length, 3);
});
