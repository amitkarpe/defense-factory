// A11, the start half: only the exact words MOCK and LIVE are a mode.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMode, wrongMode } from './mode.ts';

test('the mode is MOCK when unset, and only the exact words MOCK and LIVE are accepted', () => {
  assert.equal(readMode({}), 'MOCK');
  assert.equal(readMode({ DF_CONSOLE_MODE: 'MOCK' }), 'MOCK');
  assert.equal(readMode({ DF_CONSOLE_MODE: 'LIVE' }), 'LIVE');
  for (const bad of [
    '',
    'live',
    'mock',
    'Live',
    'PROD',
    'LAB',
    ' LIVE',
    'LIVE ',
    'LIVE\n',
    'MOCK,LIVE',
    '1',
  ]) {
    assert.throws(
      () => readMode({ DF_CONSOLE_MODE: bad }),
      /must be MOCK or LIVE, exactly/,
      JSON.stringify(bad),
    );
  }
  assert.match(wrongMode('LIVE'), /runs in LIVE mode/);
});
