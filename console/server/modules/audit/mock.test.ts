// Goal N: MOCK Audit shows what the sample fixes did today on top, and the generated lines end yesterday.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { MOCK_LINES, mockSource } from './mock.ts';

const NOW = new Date(2026, 10, 24, 20, 30);
const START_OF_TODAY = new Date(2026, 10, 24).getTime();
const real = (id: string, at: string, who: string, outcome: string): LedgerEntry => ({
  id,
  at,
  kind: 'approved',
  mode: 'MOCK',
  who,
  what: 'curl on 2 servers',
  outcome,
  approval: 'HUMAN',
});

test('today’s real actions come first, with their own names; the generated lines end before today', () => {
  let log: LedgerEntry[] = [];
  const source = mockSource(
    () => log,
    () => NOW,
  );
  const none = source.entries({} as never);
  assert.equal(none.length, MOCK_LINES);
  assert.ok(Date.parse(none[0].at) < START_OF_TODAY, 'the newest generated line is from yesterday or older');

  log = [
    real('a2', NOW.toISOString(), 'Mei Lin', 'Fixed on 2 servers.'),
    real('a1', new Date(NOW.getTime() - 60_000).toISOString(), 'Ben Tan', 'Started'),
  ];
  const rev = source.rev({} as never);
  const now = source.entries({} as never);
  assert.equal(now.length, MOCK_LINES + 2);
  assert.deepEqual(
    now.slice(0, 2).map((e) => [e.id, e.who]),
    [
      ['a2', 'Mei Lin'],
      ['a1', 'Ben Tan'],
    ],
  );
  assert.ok(
    Date.parse(now[0].at) > Date.parse(now[2].at),
    'the real action is newer than every generated line',
  );

  // A change of an outcome (the sample fix finishes) changes the revision, so the pages read again.
  log = [{ ...log[0], outcome: 'Fixed on 2 servers. Checked again.' }, log[1]];
  assert.notEqual(source.rev({} as never), rev);

  // A selection carries the revision and the list caps its length: it stays short for many actions.
  log = Array.from({ length: 200 }, (_, i) => real(`b${i}`, NOW.toISOString(), 'Ben Tan', 'Started'));
  assert.ok(source.rev({} as never).length < 40);
});
