// The Functions page's facts (docs/foundation/M4.md, slice 5): no check yet, functions that are not judged,
// and the old card's sample after its check.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Functions } from '../../../../contract/operations.ts';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { NOT_CHECKED } from './facts.ts';
import { functionsCommands, functionsFacts } from './functions.ts';

const due = { at: '2026-11-13T01:00:00.000Z', overdue: true };

test('no function check yet: "Not checked" on every count, and nothing is green', () => {
  const f = functionsFacts({ prefix: 'lab-', checked: false, due });
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.note]),
    [
      ['functions', '—', NOT_CHECKED],
      ['old', '—', NOT_CHECKED],
      ['libs', '—', NOT_CHECKED],
      ['due', 'Now', 'No check yet'],
    ],
  );
  assert.ok(!f.tiles.some((t) => t.tone === 'ok'));
  assert.ok(f.panels.every((p) => p.rows.length === 0 && p.empty.startsWith('Not checked')));
});

test('not scanned, OSV silent, a layer or an unknown runtime: never green; only both sources clean is', () => {
  const fn = {
    runtime: 'python3.13',
    status: 'supported',
    codeSha: 'c',
    lastModified: '2026-11-10T00:00:00.000Z',
    scanned: true,
    libs: [],
    osvOk: true,
  };
  const p = {
    prefix: 'lab-',
    checked: true,
    due,
    functions: [
      { ...fn, name: 'a', scanned: false },
      { ...fn, name: 'b', osvOk: false },
      { ...fn, name: 'c', layers: 1 },
      { ...fn, name: 'd', status: 'unknown' },
      { ...fn, name: 'e' },
    ],
  } as unknown as Functions;
  const f = functionsFacts(p);
  assert.deepEqual(
    f.panels[0]!.rows.map((r) => r.badge?.text),
    ['Could not be scanned', 'Not judged', 'Not judged', 'Not judged', 'Clean in both sources'],
  );
  assert.equal(f.panels[0]!.rows.filter((r) => r.badge?.tone === 'ok').length, 1);
  assert.equal(f.tiles[2]!.note, '4 functions not judged');
});

test('the old card’s sample after its check: one old runtime, one vulnerable library, two fixes on offer', () => {
  const { jobId } = sampleOps.functionCheck();
  sampleOps.functionJob(jobId);
  sampleOps.functionJob(jobId);
  const f = functionsFacts(sampleOps.functions());
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.id, t.value, t.tone]),
    [
      ['functions', '2', 'plain'],
      ['old', '1', 'warn'],
      ['libs', '1', 'warn'],
    ],
  );
  assert.deepEqual(
    f.panels[0]!.rows.map((r) => r.badge?.text),
    ['Old runtime', '1 vulnerable library'],
  );
  assert.deepEqual(
    f.panels[1]!.rows.map((r) => r.text),
    ['python3.8 → python3.13', 'libraries: urllib3 1.26.4'],
  );
});

test('the tile counts each vulnerable library, not each function that holds one', () => {
  const fn = {
    runtime: 'python3.13',
    status: 'supported',
    codeSha: 'c',
    lastModified: '2026-11-10T00:00:00.000Z',
    scanned: true,
    osvOk: true,
  };
  const lib = (name: string) => ({ name, installed: '1.0' });
  const p = {
    prefix: 'lab-',
    checked: true,
    due,
    functions: [
      { ...fn, name: 'a', libs: [lib('urllib3'), lib('requests'), lib('idna')] },
      { ...fn, name: 'b', libs: [] },
    ],
  } as unknown as Functions;
  const f = functionsFacts(p);
  assert.equal(f.tiles.find((t) => t.id === 'libs')!.value, '3');
  assert.equal(f.panels[0]!.rows[0]!.badge?.text, '3 vulnerable libraries');
});

test('the buttons (M5, slice 4): Check now always; the fix only for a fresh check with offers, after a manager', () => {
  const fresh = sampleOps.functions();
  assert.deepEqual(
    functionsCommands({ ...fresh, checked: false }).map((c) => c.action),
    ['operations.function-check'],
  );
  const offered = {
    ...fresh,
    checked: true,
    fresh: true,
    set: 'digest-1',
    offers: [{}, {}],
  } as unknown as typeof fresh;
  const c = functionsCommands(offered);
  assert.deepEqual(
    c.map((x) => [x.action, x.title, x.ends]),
    [
      ['operations.function-fix', 'Ask to fix 2 functions', 'asked'],
      ['operations.function-check', 'Check now', undefined],
    ],
  );
  assert.deepEqual(c[0].input, { set: 'digest-1' });
  assert.equal(functionsCommands({ ...offered, fresh: false }).length, 1, 'an old check offers no change');
});
