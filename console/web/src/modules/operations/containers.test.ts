// The Containers page's facts (docs/foundation/M4.md, slice 5): no check yet, an image that could not be scanned,
// and the old card's sample after its check.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Containers } from '../../../../contract/operations.ts';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { containersCommands, containersFacts } from './containers.ts';
import { NOT_CHECKED } from './facts.ts';

const due = { at: '2026-11-13T01:00:00.000Z', overdue: true };

test('no container check yet: "Not checked" on every count, and nothing is green', () => {
  const f = containersFacts({ repo: 'lab-images', checked: false, due });
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.note]),
    [
      ['images', '—', NOT_CHECKED],
      ['open', '—', NOT_CHECKED],
      ['rebuild', '—', NOT_CHECKED],
      ['due', 'Now', 'No check yet'],
    ],
  );
  assert.ok(!f.tiles.some((t) => t.tone === 'ok'));
  assert.ok(f.panels.every((p) => p.rows.length === 0 && p.empty.startsWith('Not checked')));
});

test('an image that could not be scanned is red, and one source alone is never green', () => {
  const scan = {
    digest: 'd1',
    pushed: '2026-11-10T00:00:00.000Z',
    os: 'Amazon Linux 2023',
    counts: {},
    total: 0,
    packages: [],
  };
  const p = {
    repo: 'lab-images',
    checked: true,
    due,
    images: [
      { ...scan, tag: 'a', scanned: false, error: 'timeout' },
      { ...scan, tag: 'b', scanned: true },
    ],
  } as unknown as Containers;
  const f = containersFacts(p);
  assert.deepEqual(
    f.panels[0]!.rows.map((r) => r.badge),
    [
      { text: 'Could not be scanned', tone: 'danger' },
      { text: 'Trivy found none: one source', tone: 'info' },
    ],
  );
  assert.equal(f.tiles[1]!.note, '1 image could not be scanned');
});

test('the old card’s sample after its check: two images, one with 34 known, one rebuild on offer', () => {
  const { jobId } = sampleOps.containerCheck();
  sampleOps.containerJob(jobId);
  sampleOps.containerJob(jobId);
  const f = containersFacts(sampleOps.containers());
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.id, t.value, t.tone]),
    [
      ['images', '2', 'plain'],
      ['open', '1', 'danger'],
      ['rebuild', '1', 'warn'],
    ],
  );
  assert.deepEqual(f.panels[0]!.rows[0]!.badge, {
    text: '34 known vulnerabilities · 2 critical',
    tone: 'danger',
  });
  assert.match(f.panels[1]!.rows[0]!.title, /^sample-a-old → sample-a-old-on-/);
  assert.equal(f.running, false);
});

test('the buttons (M5, slice 4): Check now always; the rebuild only for a fresh check with offers, after a manager', () => {
  const fresh = sampleOps.containers();
  assert.deepEqual(
    containersCommands({ ...fresh, checked: false }).map((c) => c.action),
    ['operations.container-check'],
  );
  const offered = {
    ...fresh,
    checked: true,
    fresh: true,
    set: 'digest-1',
    offers: [{}, {}],
  } as unknown as typeof fresh;
  const c = containersCommands(offered);
  assert.deepEqual(
    c.map((x) => [x.action, x.title, x.ends]),
    [
      ['operations.container-rebuild', 'Ask to rebuild 2 images on the newest base', 'asked'],
      ['operations.container-check', 'Check now', undefined],
    ],
  );
  assert.deepEqual(c[0].input, { set: 'digest-1' });
  assert.equal(containersCommands({ ...offered, fresh: false }).length, 1, 'an old check offers no change');
});
