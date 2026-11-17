import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textToRead } from './example.ts';

test('a read that comes before the example uses the example once it arrives', async () => {
  let arrive: (text: string) => void = () => undefined;
  const pending = new Promise<string>((resolve) => (arrive = resolve));
  const read = textToRead(pending, '');
  arrive('cve,package\nCVE-1,curl\n');
  assert.equal(await read, 'cve,package\nCVE-1,curl\n');
});

test('with no example on its way, the read uses the text in the box', async () => {
  assert.equal(await textToRead(null, 'typed'), 'typed');
});

test('an example that did not come reads nothing', async () => {
  assert.equal(await textToRead(Promise.reject(new Error('down')), 'old'), null);
});
