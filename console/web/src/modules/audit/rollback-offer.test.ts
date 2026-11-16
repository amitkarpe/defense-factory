// Issue 397: the Roll back offer is a local authorization. An imported line is evidence only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LedgerEntry } from '../../../../../app/src/core/ledger.ts';
import { rollbackOffered } from './rollback-offer.ts';

const undo = (state: 'offered' | 'done'): NonNullable<LedgerEntry['proof']>['undo'] => [
  {
    server: 'lab-a',
    pkg: 'curl-minimal',
    transaction: 7,
    packages: [{ name: 'curl-minimal', from: '8.0.0', to: '8.0.1' }],
    state,
    note: '',
  },
];

const line = (more: Partial<LedgerEntry> = {}): Pick<LedgerEntry, 'kind' | 'imported' | 'proof'> => ({
  kind: 'approved',
  proof: { undo: undo('offered') } as LedgerEntry['proof'],
  ...more,
});

test('a local approved line with an offer shows Roll back', () => {
  assert.equal(rollbackOffered(line()), true);
});

test('an imported approved line with an offer does not show Roll back', () => {
  assert.equal(rollbackOffered(line({ imported: '2026-11-16T00:07:00.000Z' })), false);
});

test('a local line with nothing left to take back does not show Roll back', () => {
  assert.equal(rollbackOffered(line({ proof: { undo: undo('done') } as LedgerEntry['proof'] })), false);
  assert.equal(rollbackOffered(line({ kind: 'rollback' })), false);
});
