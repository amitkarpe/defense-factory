// Row 63: the Fleet page's two lines, in the old card's words (Goal 42, M4 slice 4.3). The plan uses the saved batch
// size and the sample fleet's eight servers; the state uses the saved window and one moment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { batchPlanText } from '../../../../../app/src/core/batches.ts';
import { fleetLines } from './fleetLines.ts';

/** A moment in Singapore time (UTC+8, no daylight saving). */
const at = (hour: number): Date => new Date(Date.UTC(2026, 10, 17, hour - 8));

test('the example plan uses the saved batch size and the sample fleet’s eight servers', () => {
  assert.deepEqual(fleetLines(4, null, at(10)), [
    { label: 'Example plan of 8 servers', value: `${batchPlanText(8, 4)}.` },
    { label: 'Restart window', value: 'No window: a restart may start at any time.' },
  ]);
  assert.equal(
    fleetLines(2, null, at(10))[0]?.value,
    '8 servers in 5 batches: the first server alone, then 2 servers, then 2 servers, then 2 servers, then 1 server, with a health check after each batch.',
  );
});

test('the window state says when a restart waits, and who may start one anyway', () => {
  assert.deepEqual(fleetLines(2, { start: 12, end: 14 }, at(10))[1], {
    label: 'Restart window',
    value:
      'Closed now: a fix that restarts a server waits until 12:00. A manager can start one anyway, with a reason.',
  });
  assert.equal(
    fleetLines(2, { start: 9, end: 11 }, at(10))[1]?.value,
    'Open now: a fix that restarts a server may start.',
  );
  // The end hour is not inside the window, and a window may cross midnight.
  assert.match(
    fleetLines(2, { start: 22, end: 4 }, at(4))[1]?.value ?? '',
    /^Closed now: .* waits until 22:00\./,
  );
  assert.match(fleetLines(2, { start: 22, end: 4 }, at(23))[1]?.value ?? '', /^Open now: /);
});
