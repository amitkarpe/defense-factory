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
import { fakeBridge, PAGE, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { IN_THE_LAB, noticeModule, sampleNotices } from './index.ts';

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

test('LIVE: no sample notice, and the reader says where it is', async () => {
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
  assert.match(await r.text(), new RegExp(IN_THE_LAB.slice(0, 30)));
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
