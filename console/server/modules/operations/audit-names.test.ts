// Goal O, milestone 4 (#592): every action type of Operations leaves an audit line that names the person who asked.
// The table below must name every command: a new action type fails this test until it is added here.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXPORT_FORMAT } from '../../../../app/src/core/transfer.ts';
import { PAGE, post, server } from '../../test/app.ts';
import { COMMANDS } from './commands.ts';
import { operationsModule } from './index.ts';

/** One input per action type that passes its input rules. The things named need not exist: the line is written at the ask. */
const INPUTS: Record<string, object> = {
  'patch-scan': {},
  'patch-install': { set: 'seen list', restart: false },
  'image-make': {},
  'image-replace': { image: 'image-a' },
  'image-rollback': {},
  'image-delete': {},
  'rule-check': {},
  'rule-fix': { set: 'seen list', fixes: ['close-inbound'] },
  'cost-check': {},
  'cost-tidy': { set: 'seen list' },
  'container-check': {},
  'container-rebuild': { set: 'seen list' },
  'container-propose': { set: 'seen list' },
  'function-check': {},
  'function-fix': { set: 'seen list' },
  'notice-drop': { name: 'a.csv', text: 'cve,package,fixed_version,severity,title\n' },
  'fix-run': { matchId: 'match-1', groupIds: ['curl@1.0'] },
  'fix-second': { pendingId: 'pending-1' },
  'fix-decline-second': { pendingId: 'pending-1', reason: 'Not now' },
  'fix-decline': { matchId: 'match-1', groupIds: ['curl@1.0'], reason: 'Not now' },
  'notice-answer': { matchId: 'match-1', outcome: 'hosted' },
  'fix-rollback': { entryId: 'line-1' },
  'shield-apply': {
    planId: '00000000-0000-4000-8000-000000000001',
    what: 'Shield a: stop and disable httpd',
  },
  'shield-undo': { entryId: 'line-1' },
  'notice-replied': { dropId: 'line-1', file: 'a.csv' },
  'still-check': { entryId: 'line-1' },
  'still-check-all': {},
  'mail-done': { names: ['a.eml'] },
  'mail-pull': {},
  'memory-import': { file: { format: EXPORT_FORMAT, version: 1, entries: [] } },
};

test('every Operations action type writes an audit line with the name of the person who asked', async () => {
  assert.deepEqual(
    Object.keys(INPUTS).sort(),
    COMMANDS.map((c) => c.operation).sort(),
    'name every action type',
  );
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  let n = 0;
  for (const { operation, action } of COMMANDS) {
    const r = await s.call(
      `/v1/operations/commands/${operation}`,
      {
        ...PAGE,
        'x-df-person': encodeURIComponent('Ben Tan'),
        'idempotency-key': `audit-name-${String(++n).padStart(6, '0')}`,
      },
      post(JSON.stringify({ input: INPUTS[operation] })),
    );
    const body = (await r.json()) as { command?: { id: string }; error?: string };
    assert.ok(body.command, `${operation}: ${r.status} ${body.error}`);
    const lines = s.store.read.all<{ actor: string; action: string }>(
      'SELECT actor, action FROM events WHERE command = ?',
      body.command!.id,
    );
    // A later line of the server's own (a finished job) may follow: at least one line names the asker.
    assert.ok(
      lines.some((line) => line.actor === 'Ben Tan' && line.action === action),
      `${operation}: no audit line names the asker`,
    );
  }
});
