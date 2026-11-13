// The Images page's facts (docs/foundation/M4.md, slice 2): the old card's sample, and a lab with images.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { imagesFacts } from './images.ts';

test('the old card’s sample: no image yet, so no server is called behind and nothing is green', () => {
  const f = imagesFacts(sampleOps.images());
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.tone]),
    [
      ['newest', 'None', 'warn'],
      ['behind', '—', 'plain'],
      ['old', '0', 'plain'],
      ['due', 'Now', 'warn'],
    ],
  );
  assert.deepEqual(
    f.panels[0].rows.map((r) => [r.title, r.badge?.text]),
    [
      ['sample-server-a', 'Base image'],
      ['sample-server-b', 'Base image'],
    ],
  );
  assert.equal(f.panels[2].rows.length, 0);
});

test('a lab with a new image: one server behind, one old image, and what Approve would do', () => {
  const at = '2026-11-10T02:00:00.000Z';
  const f = imagesFacts(
    {
      servers: [
        { server: 'lab-a', image: 'defense-factory-image-2026-11', launched: at },
        { server: 'lab-b', image: 'defense-factory-image-2026-10', launched: at },
      ],
      images: [
        {
          name: 'defense-factory-image-2026-11',
          createdAt: at,
          state: 'available',
          builder: 'lab-a',
          installed: 130,
          usedBy: ['lab-a'],
        },
        {
          name: 'defense-factory-image-2026-10',
          createdAt: '2026-10-10T02:00:00.000Z',
          state: 'available',
          builder: 'lab-a',
          installed: 120,
          usedBy: ['lab-b'],
        },
        {
          name: 'defense-factory-image-2026-09',
          createdAt: '2026-09-10T02:00:00.000Z',
          state: 'available',
          builder: 'lab-a',
          installed: 110,
          usedBy: [],
        },
      ],
      newest: 'defense-factory-image-2026-11',
      summary: 'The newest image is ready. 1 server does not run from it yet.',
      baseName: 'al2023',
      due: { at: '2026-12-10T02:00:00.000Z', overdue: false },
      cannotMake: '',
      replace: ['lab-b'],
      old: ['defense-factory-image-2026-09'],
      rollback: [],
    },
    new Date('2026-11-14T02:00:00.000Z'),
  );
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.tone]),
    [
      ['newest', 'Ready', 'ok'],
      ['behind', '1 of 2', 'warn'],
      ['old', '1', 'warn'],
      ['due', 'In 26 days', 'plain'],
    ],
  );
  assert.deepEqual(
    f.panels[0].rows.map((r) => r.badge?.text),
    ['Newest image', 'Older image'],
  );
  assert.match(f.panels[1].rows[0].text, /^Approve covers defense-factory-image-2026-11\. Order: lab-b\./);
  assert.equal(f.panels[2].rows[0].title, 'defense-factory-image-2026-11 · newest');
});
