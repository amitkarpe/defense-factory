// What Approvals says after an approval, and after a fix run (PR #270, the gatekeeper's items 5 and 6).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approved, doneWords, runVerdict } from './facts.ts';

const answer = (state: string, result: unknown) =>
  ({ command: { state, result } }) as Parameters<typeof approved>[0];

test('an approval: waits, a run, a job, or done at once; a refusal keeps its words', () => {
  assert.deepEqual(approved(answer('done', { pendingId: 'p-1' })), { kind: 'waits' });
  assert.deepEqual(approved(answer('done', { runId: 'r-1' })), { kind: 'run', runId: 'r-1' });
  assert.deepEqual(approved(answer('done', { jobId: 'j-1' })), { kind: 'job' });
  // A decline, a confirm, "replied" and the bridge's roll-back answer { ok: true }: done, not "did not start".
  assert.deepEqual(approved(answer('done', { ok: true })), { kind: 'done' });
  assert.deepEqual(approved(answer('done', null)), { kind: 'done' });
  assert.throws(
    () => approved(answer('failed', { error: 'Outside the window.' })),
    /^Error: Outside the window\.$/,
  );
  assert.throws(() => approved(answer('unknown', null)), /did not say/);
});

test('a fix run: only every server fixed and healthy is "ran"', () => {
  const fixed = [
    { server: 'a', status: 'fixed' },
    { server: 'a', status: 'fixed' },
    { server: 'b', status: 'fixed' },
  ];
  assert.equal(runVerdict({ state: 'done', results: fixed }), 'The fix ran: 2 servers fixed and healthy.');
  // The packages were fixed, but the last batch's health check failed: never a green "ran".
  assert.throws(
    () =>
      runVerdict({
        state: 'done',
        results: fixed,
        proof: { batches: [{ state: 'unhealthy', sick: ['b'] }] },
      }),
    /The fix stopped: b not healthy/,
  );
  assert.throws(
    () => runVerdict({ state: 'done', results: fixed, proof: { batches: [{ state: 'stopped' }] } }),
    /stopped before every server was done\. A person looks/,
  );
  // The stopped note names every server that is not fixed (Goal 42, M2 slice 2.1: FUTURE row 60).
  assert.throws(
    () =>
      runVerdict({
        state: 'done',
        results: [
          { server: 'a', status: 'fixed' },
          { server: 'a', status: 'not-fixed' },
          { server: 'b', status: 'not-started' },
        ],
        proof: { batches: [{ state: 'stopped' }] },
      }),
    /^Error: The fix stopped before every server was done: a, b not fixed\. A person looks\.$/,
  );
  assert.throws(
    () =>
      runVerdict({
        state: 'done',
        results: [
          { server: 'a', status: 'fixed' },
          { server: 'b', status: 'needs-person' },
        ],
        proof: { batches: [{ state: 'unhealthy' }] },
      }),
    /^Error: The fix stopped before every server was done: b not fixed\. A person looks\.$/,
  );
  assert.throws(
    () => runVerdict({ state: 'done', results: [...fixed, { server: 'c', status: 'needs-person' }] }),
    /2 of 3 servers fixed\. A person looks at c/,
  );
  assert.throws(() => runVerdict({ state: 'done', error: 'SSM said no.' }), /did not complete: SSM said no/);
  assert.throws(() => runVerdict({ state: 'done', results: [] }), /0 of 0 servers/);
});

test('a roll-back that the bridge answers at once has only started', () => {
  assert.match(doneWords('fix-rollback'), /roll-back started/);
  assert.equal(doneWords('fix-decline'), 'Approved. Done.');
});
