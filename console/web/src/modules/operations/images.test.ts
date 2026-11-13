// The Images page's facts (docs/foundation/M4.md, slice 2): the old card's sample, and a lab with images.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { imagesCommands, imagesFacts } from './images.ts';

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

test('the buttons (M5, slice 2): each shows only when it has work, and every one waits for a manager', () => {
  const fresh = sampleOps.images();
  assert.ok(fresh.cannotMake, 'the fresh sample is not patched: no image can be made');
  assert.deepEqual(imagesCommands(fresh), []);
  const c = imagesCommands({
    ...fresh,
    cannotMake: '',
    newest: 'defense-factory-image-2026-11',
    replace: ['lab-b'],
    rollback: [{ server: 'lab-a', to: 'defense-factory-image-2026-10' }],
    old: ['defense-factory-image-2026-09', 'defense-factory-image-2026-08'],
  });
  assert.deepEqual(
    c.map((x) => [x.action, x.title, x.ends]),
    [
      ['operations.image-replace', 'Ask to replace 1 server', 'asked'],
      ['operations.image-make', 'Ask to make this month’s image', 'asked'],
      ['operations.image-rollback', 'Ask to roll back 1 server', 'asked'],
      ['operations.image-delete', 'Ask to delete 2 old images', 'asked'],
    ],
  );
  assert.deepEqual(
    c[0].input,
    { image: 'defense-factory-image-2026-11' },
    'the replace names the image it saw',
  );
});
