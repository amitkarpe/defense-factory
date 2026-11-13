// The Patching page's facts (docs/foundation/M4.md, slice 1): the old card's sample, and a lab never scanned.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { confirmed } from './facts.ts';
import { NOT_CHECKED, patchingCommands, patchingFacts } from './patching.ts';

test('the old card’s sample: both servers behind, ten patches, the first one critical', () => {
  const f = patchingFacts(sampleOps.patching());
  assert.equal(f.checked, true);
  assert.deepEqual(
    f.tiles.map((t) => [t.id, t.value, t.tone]),
    [
      ['behind', '2 of 2', 'warn'],
      ['missing', '10', 'warn'],
      ['restart', '0', 'ok'],
      ['due', 'Now', 'warn'],
    ],
  );
  assert.deepEqual(
    f.panels[0].rows.map((s) => s.badge?.text),
    ['10 patches missing · 6 security', '8 patches missing · 6 security'],
  );
  assert.deepEqual(f.panels[2].rows[0].badge, { text: 'Critical', tone: 'danger' });
  assert.equal(f.panels[2].rows[0].text, 'sample-server-a, sample-server-b · SAMPLE-CVE-1');
  assert.match(f.panels[1].rows[2].text, /^Scan only, every Monday at 10:00 SGT\./);
});

test('a lab never scanned is "Not checked", and nothing on the page is green', () => {
  const f = patchingFacts({
    servers: [{ server: 'lab-a', missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 }],
    missing: [],
    patches: 0,
    set: '',
    summary: 'Not scanned yet.',
    schedule: null,
    due: { at: '2026-11-13T01:00:00.000Z', overdue: true },
  });
  assert.equal(f.checked, false);
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.value, t.note]),
    [
      ['—', NOT_CHECKED],
      ['—', NOT_CHECKED],
      ['—', NOT_CHECKED],
    ],
  );
  assert.deepEqual(f.panels[0].rows[0].badge, { text: NOT_CHECKED, tone: 'plain' });
  const tones = [...f.tiles.map((t) => t.tone), ...f.panels[0].rows.map((s) => s.badge?.tone)];
  assert.ok(!tones.includes('ok'), `no green: ${tones.join(', ')}`);
});

test('one server scanned and one never scanned: the scanned one counts, and nothing is green', () => {
  const f = patchingFacts({
    servers: [
      {
        server: 'lab-a',
        operation: 'Scan',
        at: '2026-11-13T01:00:00.000Z',
        missing: 0,
        security: 0,
        installed: 120,
        restartPending: 0,
        failed: 0,
      },
      { server: 'lab-b', missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 },
    ],
    missing: [],
    patches: 0,
    set: '',
    summary: 'Every approved patch is installed on 1 server.',
    schedule: null,
    due: { at: '2026-11-13T01:00:00.000Z', overdue: true },
  });
  assert.equal(f.checked, false);
  assert.deepEqual(
    f.tiles.slice(0, 3).map((t) => [t.value, t.tone]),
    [
      ['0 of 2', 'plain'],
      ['0', 'plain'],
      ['0', 'plain'],
    ],
  );
  assert.equal(f.tiles[0].note, '1 server not checked');
  assert.equal(f.panels[2].empty, 'Nothing missing on the scanned servers; 1 server not checked.');
  assert.deepEqual(
    f.panels[0].rows.map((s) => s.badge?.text),
    ['Up to date', 'Not checked'],
  );
});

test('a server with failed patches and none missing is not "Up to date"', () => {
  const f = patchingFacts({
    servers: [
      {
        server: 'lab-a',
        operation: 'Install',
        at: '2026-11-13T01:00:00.000Z',
        missing: 0,
        security: 0,
        installed: 120,
        restartPending: 0,
        failed: 2,
      },
    ],
    missing: [],
    patches: 0,
    set: '',
    summary: '1 server has 2 failed patches.',
    schedule: null,
    due: { at: '2026-11-13T01:00:00.000Z', overdue: true },
  });
  assert.deepEqual(f.panels[0].rows[0].badge, { text: '2 patches failed', tone: 'danger' });
  assert.deepEqual([f.tiles[0].value, f.tiles[0].tone], ['1 of 1', 'warn']);
  assert.equal(f.tiles[2].tone, 'warn');
});

test('the buttons (M5): a scan always; an install only when every server was scanned and a patch is missing', () => {
  const p = sampleOps.patching();
  const ids = (q: typeof p) => patchingCommands(q).map((c) => c.id);
  assert.deepEqual(ids(p), ['patch-scan', 'patch-install', 'patch-install-restart']);
  assert.deepEqual(patchingCommands(p)[1]!.input, { set: p.set, restart: false });
  assert.deepEqual(ids({ ...p, patches: 0 }), ['patch-scan']);
  assert.deepEqual(
    ids({ ...p, servers: p.servers.map((s, i) => (i ? s : { ...s, operation: undefined })) }),
    ['patch-scan'],
  );
  assert.deepEqual(ids({ ...p, servers: [] }), []);
});

test('a start is announced only when the server confirms it; a refused or silent bridge shows its words (#264)', () => {
  const said = 'Scan started.';
  const answer = (state: string, result?: object) => ({ command: { state, result } });
  assert.equal(confirmed(answer('done', { jobId: 'job-1' }), said), said);
  assert.equal(confirmed(answer('asked'), 'Asked.', 'asked'), 'Asked.');
  // The journal answers 200 with "failed" when the bridge refused or did not answer.
  assert.throws(() => confirmed(answer('failed', { error: 'The list of patches changed.' }), said), {
    message: 'The list of patches changed.',
  });
  assert.throws(
    () => confirmed(answer('failed', { error: 'The bridge on this Mac does not answer.' }), said),
    {
      message: 'The bridge on this Mac does not answer.',
    },
  );
  assert.throws(() => confirmed(answer('unknown'), said), /did not say whether/);
  assert.throws(() => confirmed(answer('done', {}), said), /did not start/);
  assert.throws(() => confirmed(answer('asked'), said), /did not start/);
});
