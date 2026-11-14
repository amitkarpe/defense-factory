// AWS's own record on the Audit page (Goal 15; Goal 41, M2): the note names the session, and each change names the
// command document that ran, as the old page's trail did. MOCK has no trail (sample lines ran nowhere), so the words
// are tested here, before any lab run.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Trail } from '../../../../../app/src/core/trail.ts';
import { trailWords } from './trail.ts';

const note = (changes: number, session: string): string =>
  `AWS recorded ${changes} change${changes === 1 ? '' : 's'} and 3 read-only calls by the role defense-factory-bridge, session ${session}.`;

test('a fix: the note names the session, and both sends name the fixed command', () => {
  const t: Trail = {
    state: 'found',
    role: 'defense-factory-bridge',
    session: 'test-agent-as-Mei-Lin@worker1',
    writes: [
      {
        at: '2026-11-14T09:00:01Z',
        name: 'SendCommand',
        service: 'ssm',
        detail: 'defense-factory-lab-worker1-update-packages',
      },
      {
        at: '2026-11-14T09:00:02Z',
        name: 'SendCommand',
        service: 'ssm',
        detail: 'defense-factory-lab-worker1-update-packages',
      },
    ],
    reads: 3,
    note: note(2, 'test-agent-as-Mei-Lin@worker1'),
    readAt: '2026-11-14T09:10:00Z',
  };
  const words = trailWords(t);
  assert.ok(words.startsWith('AWS’s record: AWS recorded 2 changes'));
  assert.ok(words.includes('session test-agent-as-Mei-Lin@worker1.'));
  assert.equal(words.split('SendCommand defense-factory-lab-worker1-update-packages (ssm)').length - 1, 2);
});

test('a change that failed keeps AWS’s words, and only the first five changes show', () => {
  const writes = Array.from({ length: 7 }, (_, i) => ({
    at: `2026-11-14T09:00:0${i}Z`,
    name: 'DeleteVolume',
    service: 'ec2',
    detail: '',
    ...(i === 0 ? { failed: 'UnauthorizedOperation' } : {}),
  }));
  const t: Trail = {
    state: 'found',
    role: 'defense-factory-bridge',
    session: 'test-agent@worker1',
    writes,
    reads: 0,
    note: note(7, 'test-agent@worker1'),
    readAt: '2026-11-14T09:10:00Z',
  };
  const words = trailWords(t);
  assert.ok(words.includes('DeleteVolume (ec2) failed: UnauthorizedOperation'));
  assert.equal(words.split('DeleteVolume (ec2)').length - 1, 5);
});
