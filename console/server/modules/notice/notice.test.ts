// The Notice module (docs/foundation/M2.md, slice 4). The old side is the old page's own sample-mode drop
// (app/src/backend.ts, sampleBackend), on every sample notice. Then the pasted notice, and LIVE.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import type { NoticeRow } from '../../../contract/notice.ts';
import { sampleBackend } from '../../../../app/src/backend.ts';
import { SAMPLE_SERVERS } from '../../../../app/src/core/samplenotice.ts';
import type { Page } from '../../kernel/list.ts';
import { BRIDGE_FAILED, NO_BRIDGE } from '../../kernel/bridge.ts';
import { fakeBridge, PAGE, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { fromBridge, IN_LIVE, noticeModule, readNotice, sampleNotices } from './index.ts';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const noProvider = () => {
  throw new Error('nothing runs in this test');
};
const mock = () => server('MOCK', undefined, undefined, [noticeModule()]);
const read = (s: ReturnType<typeof mock>, text: string, name = 'pasted.csv') =>
  s.call('/v1/notice/read', PAGE, post(JSON.stringify({ name, text })));

test('each sample notice reads as on the old page with sample data', async () => {
  const s = mock();
  const rows = ((await (await s.call('/v1/notice/samples?limit=200')).json()) as Page<NoticeRow>).data;
  const files = sampleNotices();
  assert.ok(files.length >= 10, 'the sample notices are there');
  assert.deepEqual(
    rows.map((r) => r.id),
    files.map((f) => f.name),
  );
  for (const [i, f] of files.entries()) {
    // A new old page for each file: no earlier fix is remembered.
    const old = await sampleBackend(SAMPLE_SERVERS, noProvider, memory()).drop([f], []);
    const row = rows[i];
    assert.equal(row.items, old.itemCount, f.name);
    assert.deepEqual(row.problems, old.problems, f.name);
    assert.deepEqual(row.notHere, old.match.notHere, f.name);
    assert.deepEqual(
      row.fixes.map((x) => [x.pkg, x.fixedVersion, x.urgency, x.servers, x.critical]),
      old.match.groups.map((g) => [g.pkg, g.fixedVersion, g.urgency, g.servers.length, g.critical ?? '']),
      f.name,
    );
  }
  // The example has fixes; a text notice goes to a person.
  assert.equal(rows[0].state, 'fixes');
  assert.ok(rows.some((r) => r.state === 'person'));
});

test('a pasted notice is read the same way, and nothing else is accepted', async () => {
  const s = mock();
  const [example] = sampleNotices();
  const answer = (await (await read(s, example.text)).json()) as NoticeRow;
  const old = await sampleBackend(SAMPLE_SERVERS, noProvider, memory()).drop(
    [{ name: 'pasted.csv', text: example.text }],
    [],
  );
  assert.equal(answer.items, old.itemCount);
  assert.equal(answer.fixes.length, old.match.groups.length);
  assert.equal((await read(s, '   ')).status, 400);
  assert.equal((await read(s, 'x'.repeat(256 * 1024 + 1))).status, 413);
  // Without the page's header the read is refused, as every route of the console.
  assert.equal((await s.call('/v1/notice/read', {}, post('{}'))).status, 403);
});

test('LIVE: no sample notice, and the sample reader says where the AI reader is', async () => {
  let calls = 0;
  const bridge = fakeBridge(() => {
    calls += 1;
    return Promise.reject(new Error('no bridge in this test'));
  });
  const s = server('LIVE', bridge.ask, undefined, [noticeModule()]);
  const page = (await (await s.call('/v1/notice/samples')).json()) as Page<NoticeRow>;
  assert.equal(page.total, 0);
  const r = await read(s, 'cve,package\nCVE-2023-38545,curl');
  assert.equal(r.status, 409);
  assert.match(await r.text(), new RegExp(IN_LIVE.slice(0, 30)));
  assert.equal(calls, 0, 'a reader asks no bridge');
});

test('the sample notices are found in a checkout whose path has a space', () => {
  const folder = join(tempFolder(), 'Defense Factory', 'scenarios');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'demo-notice.csv'), 'package,fixed\ncurl,8.4.0\n');
  writeFileSync(join(folder, 'other.csv'), 'not a notice');
  const files = sampleNotices(pathToFileURL(folder + '/'));
  assert.ok(pathToFileURL(folder + '/').href.includes('Defense%20Factory'));
  assert.deepEqual(files.map((f) => f.name).slice(1), ['demo-notice.csv']);
});

test('LIVE: the bridge reads it read-only, for the signed-in person, and the rows equal the old page', async () => {
  const fb = fakeBridge(async () => {
    const call = fb.calls.at(-1)!;
    if (call.url.endsWith('/api/signin/me')) return Response.json({ name: 'Mei Lin', role: 'manager' });
    if (call.url.endsWith('/api/feeds'))
      return Response.json({
        alas: { fetchedAt: '2026-11-13T01:00:00Z', newestUpdated: null },
        inspector: { ok: false, at: '2026-11-13T01:02:00Z' },
      });
    // The bridge's answer has the shape of the old page's drop: the old sample backend stands in for it.
    const { files } = JSON.parse(call.body ?? '{}') as { files: { name: string; text: string }[] };
    return Response.json(await sampleBackend(SAMPLE_SERVERS, noProvider, memory()).drop(files, []));
  });
  const s = server('LIVE', fb.ask, undefined, [noticeModule()]);
  const match = (text: string, headers: Record<string, string> = { 'x-df-session': 'mei-token' }) =>
    s.call('/v1/notice/match', { ...PAGE, ...headers }, post(JSON.stringify({ name: 'n.csv', text })));
  assert.equal(
    (await match('cve,package\nCVE-2023-38545,curl', {})).status,
    403,
    'the reader may not ask the bridge',
  );
  for (const f of sampleNotices()) {
    const r = await match(f.text);
    assert.equal(r.status, 200, f.name);
    const { agent: _agent, ...row } = (await r.json()) as NoticeRow;
    assert.deepEqual(row, { ...readNotice('n.csv', f.text), order: 0 }, f.name);
  }
  const asked = fb.calls.filter((c) => c.url.endsWith('/api/match'));
  assert.equal(asked.length, sampleNotices().length);
  assert.ok(
    asked.every(
      (c) => JSON.parse(c.body ?? '{}').readOnly === true && c.headers['x-df-session'] === 'mei-token',
    ),
  );
  assert.deepEqual(await (await s.call('/v1/notice/sources')).json(), {
    alas: { fetchedAt: '2026-11-13T01:00:00Z', newestUpdated: null },
    inspector: { ok: false, at: '2026-11-13T01:02:00Z' },
  });
  // MOCK has no bridge: the sample reader only.
  const m = mock();
  assert.equal(
    (await m.call('/v1/notice/match', { ...PAGE, 'x-df-person': 'Mei%20Lin' }, post('{"text":"x"}'))).status,
    409,
  );
});

test('LIVE: a bridge that answered but failed shows its own words, never "does not answer" (#253)', async () => {
  const who = (fb: { calls: { url: string }[] }) => fb.calls.at(-1)!.url.endsWith('/api/signin/me');
  const ask = (match: () => Response | Promise<Response>) => {
    const fb = fakeBridge(() => (who(fb) ? Response.json({ name: 'Mei Lin', role: 'manager' }) : match()));
    return server('LIVE', fb.ask, undefined, [noticeModule()]);
  };
  const read = (s: ReturnType<typeof ask>) =>
    s.call(
      '/v1/notice/match',
      { ...PAGE, 'x-df-session': 'mei-token' },
      post(JSON.stringify({ name: 'pasted.csv', text: 'cve,package\nCVE-2023-38545,curl' })),
    );
  // The bridge's own check of the lab account failed: it answered 502, in its own words.
  const said = await read(
    ask(() =>
      Response.json({ error: 'This is not the personal lab account. Nothing was run.' }, { status: 502 }),
    ),
  );
  assert.equal(said.status, 503);
  const { error } = (await said.json()) as { error: string };
  assert.equal(error, 'This is not the personal lab account. Nothing was run.', 'the bridge’s own words');
  // A bridge that answered without words of its own did answer: it says that it could not do this.
  const plain = await read(ask(() => new Response('bad gateway', { status: 502 })));
  assert.equal(plain.status, 503);
  assert.equal(((await plain.json()) as { error: string }).error, BRIDGE_FAILED);
  // Only a connection that was refused says "does not answer".
  const gone = await read(ask(() => Promise.reject(new Error('ECONNREFUSED'))));
  assert.equal(gone.status, 503);
  assert.equal(((await gone.json()) as { error: string }).error, NO_BRIDGE);
});

test('LIVE: every outcome of the bridge that needs a person is on the row, as the old page leaves it open', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 3,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [{ server: 'srv-1', pkg: 'kernel', cves: ['CVE-1'], reason: 'It needs a restart.' }],
      register: [
        { outcome: 'person', name: 'openssl', cves: ['CVE-2'], reason: 'Two products have this name.' },
      ],
      unchecked: ['curl (CVE-3)'],
    },
  });
  assert.equal(row.state, 'person');
  assert.deepEqual(row.person, [
    'srv-1: kernel. It needs a restart.',
    'openssl. Two products have this name.',
    'curl (CVE-3). Could not be checked, because no lab server answered.',
  ]);
});
