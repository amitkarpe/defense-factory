// The Notice module (docs/foundation/M2.md, slice 4). The old side is the old page's own sample-mode drop
// (app/src/backend.ts, sampleBackend), on every sample notice. Then the pasted notice, and LIVE.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { explainNotice, NO_SAMPLES, NOT_IN_LOG, type Reading } from '../../../contract/explain.ts';
import type { NoticeRow } from '../../../contract/notice.ts';
import { sampleBackend } from '../../../../app/src/backend.ts';
import { clockFor } from '../../../../app/src/core/critical.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { replyFor } from '../../../../app/src/core/notice.ts';
import { SAMPLE_SERVERS } from '../../../../app/src/core/samplenotice.ts';
import type { Page } from '../../kernel/list.ts';
import { error, fakeBridge, PAGE, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import {
  FILES_TOO_LARGE,
  fromBridge,
  IN_LIVE,
  MAX_FILES,
  MAX_FILES_BYTES,
  noticeModule,
  readNotice,
  replyAnswer,
  sampleNotices,
  TOO_MANY_FILES,
} from './index.ts';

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

test('explain reads one sample row with the same builder as the drawer, and a missing notice is not invented', async () => {
  const s = mock();
  const ok = await s.call('/v1/notice/explain?id=advisory-sample.csv');
  assert.equal(ok.status, 200);
  const body = (await ok.json()) as { id: string; found: boolean; reading: Reading[] };
  assert.equal(body.id, 'advisory-sample.csv');
  assert.equal(body.found, true);
  const rows = ((await (await s.call('/v1/notice/samples?limit=200')).json()) as Page<NoticeRow>).data;
  // The route says exactly what the builder says for that row: one text, two callers.
  assert.deepEqual(body.reading, explainNotice(rows.find((r) => r.id === 'advisory-sample.csv')!));
  assert.match(JSON.stringify(body.reading), /openssl/);
  assert.doesNotMatch(JSON.stringify(body.reading), /Bedrock|knowledge base/);
  const missing = await s.call('/v1/notice/explain?id=not-a-notice.csv');
  assert.equal(missing.status, 404);
  assert.equal(await error(missing), NOT_IN_LOG);
});

test('explain in LIVE says there are no sample notices, with 200 and no row invented', async () => {
  const live = server('LIVE', undefined, undefined, [noticeModule()]);
  const answer = await live.call('/v1/notice/explain?id=advisory-sample.csv');
  assert.equal(answer.status, 200);
  const body = (await answer.json()) as { found: boolean; reading: Reading[] };
  assert.equal(body.found, false);
  assert.deepEqual(body.reading, [{ label: 'What', text: NO_SAMPLES }]);
  assert.doesNotMatch(JSON.stringify(body), /openssl/);
});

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

test('MOCK: several files are read one by one, and each has its own row', async () => {
  const s = mock();
  const files = [
    {
      name: 'first.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n',
    },
    {
      name: 'second.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n',
    },
  ];
  const r = await s.call('/v1/notice/read', PAGE, post(JSON.stringify({ files })));
  assert.equal(r.status, 200);
  const rows = (await r.json()) as NoticeRow[];
  assert.deepEqual(
    rows.map((row) => row.id),
    ['first.csv', 'second.csv'],
  );
  assert.ok(rows[0].fixes.some((f) => f.pkg === 'curl'));
  assert.ok(rows[1].fixes.some((f) => f.pkg === 'openssl'));
});

test('MOCK: over ten files, or over 1 MB of text, is a 400 with fixed words and no file text', async () => {
  const s = mock();
  const one = { name: 'a.csv', text: 'cve,package\nCVE-2023-38545,curl\n' };
  const many = await s.call(
    '/v1/notice/read',
    PAGE,
    post(
      JSON.stringify({
        files: Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ ...one, name: `${i}.csv` })),
      }),
    ),
  );
  assert.equal(many.status, 400);
  const manyText = await many.text();
  assert.deepEqual(JSON.parse(manyText), { error: TOO_MANY_FILES });
  assert.equal(manyText.includes('CVE-2023-38545'), false);

  const secret = `${'SECRET-NOTICE-TEXT '.repeat(70_000)}`.slice(0, MAX_FILES_BYTES + 1);
  const over = await s.call(
    '/v1/notice/read',
    PAGE,
    post(JSON.stringify({ files: [{ name: 'big.txt', text: secret }] })),
  );
  assert.equal(over.status, 400);
  const body = await over.text();
  assert.deepEqual(JSON.parse(body), { error: FILES_TOO_LARGE });
  assert.equal(body.includes('SECRET-NOTICE-TEXT'), false);
});

test('LIVE: several files go to the bridge in one match call, and the row answers for the set', async () => {
  const fb = fakeBridge(async () => {
    const call = fb.calls.at(-1)!;
    if (call.url.endsWith('/api/signin/me')) return Response.json({ name: 'Mei Lin', role: 'manager' });
    const { files } = JSON.parse(call.body ?? '{}') as { files: { name: string; text: string }[] };
    return Response.json(await sampleBackend(SAMPLE_SERVERS, noProvider, memory()).drop(files, []));
  });
  const s = server('LIVE', fb.ask, undefined, [noticeModule()]);
  const files = [
    {
      name: 'first.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n',
    },
    {
      name: 'second.csv',
      text: 'cve,package,fixed_version,severity\nCVE-2022-3602,openssl,3.0.7,High\n',
    },
  ];
  const r = await s.call(
    '/v1/notice/match',
    { ...PAGE, 'x-df-session': 'mei-token' },
    post(JSON.stringify({ files })),
  );
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as NoticeRow).id, 'first.csv, second.csv');
  const asked = fb.calls.filter((call) => call.url.endsWith('/api/match'));
  assert.equal(asked.length, 1);
  assert.deepEqual(JSON.parse(asked[0].body ?? '{}').files, files);
});

test('LIVE: a file name with brackets keeps its extension, so the bridge picks the right reader', async () => {
  const fb = fakeBridge(async () => {
    const call = fb.calls.at(-1)!;
    if (call.url.endsWith('/api/signin/me')) return Response.json({ name: 'Mei Lin', role: 'manager' });
    const { files } = JSON.parse(call.body ?? '{}') as { files: { name: string; text: string }[] };
    return Response.json(await sampleBackend(SAMPLE_SERVERS, noProvider, memory()).drop(files, []));
  });
  const s = server('LIVE', fb.ask, undefined, [noticeModule()]);
  const text = 'cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,Critical\n';
  const long = `${'a'.repeat(120)}.json`;
  const files = [
    { name: 'Notice (1).txt', text },
    { name: 'mail [copy].EML', text },
    { name: long, text },
    { name: '../../x/y.csv', text },
  ];
  const r = await s.call(
    '/v1/notice/match',
    { ...PAGE, 'x-df-session': 'mei-token' },
    post(JSON.stringify({ files })),
  );
  assert.equal(r.status, 200);
  const asked = fb.calls.filter((call) => call.url.endsWith('/api/match'));
  const names = (JSON.parse(asked[0].body ?? '{}').files as { name: string }[]).map((f) => f.name);
  assert.deepEqual(names, ['Notice _1_.txt', 'mail _copy_.EML', `${'a'.repeat(75)}.json`, '.._.._x_y.csv']);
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

test('a sample notice whose name holds # or ? is read by its path, not as a URL part', () => {
  const folder = join(tempFolder(), 'scenarios');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'security #1-notice.csv'), 'package,fixed\ncurl,8.4.0\n');
  writeFileSync(join(folder, 'security?2-notice.csv'), 'package,fixed\nvim,9.0.0\n');
  const files = sampleNotices(pathToFileURL(folder + '/'));
  assert.deepEqual(
    files.slice(1).map((f) => [f.name, f.text]),
    [
      ['security #1-notice.csv', 'package,fixed\ncurl,8.4.0\n'],
      ['security?2-notice.csv', 'package,fixed\nvim,9.0.0\n'],
    ],
  );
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

test('LIVE: every outcome of the bridge that needs a person is on the row, as the old page leaves it open', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 3,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [{ server: 'srv-1', pkg: 'kernel', cves: ['CVE-1'], reason: 'It needs a restart.' }],
      register: [
        {
          outcome: 'person',
          name: 'openssl',
          cves: ['CVE-2024-2222'],
          reason: 'Two products have this name.',
        },
      ],
      unchecked: ['curl (CVE-3)'],
    },
  });
  assert.equal(row.state, 'person');
  // G41 M2 slice 2.4b: a register row names its CVE numbers, as the old page's line did
  // ("openssl (CVE-2024-2222): Two products have this name.").
  assert.deepEqual(row.person, [
    'srv-1: kernel. It needs a restart.',
    'openssl (CVE-2024-2222). Two products have this name.',
    'curl (CVE-3). Could not be checked, because no lab server answered.',
  ]);
});

/** A row as JSON, for the checks that no text of the notice reached it. */
const json = (row: NoticeRow): string => JSON.stringify(row);

test('LIVE: a person line names the CVE numbers of its register row, as the old page did (G41 M2 slice 2.4b)', () => {
  const one = fromBridge('chaser.txt', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      register: [
        {
          outcome: 'person',
          product: 'GitLab',
          name: 'gitlab',
          cves: ['CVE-2023-7028', 'not a CVE number'],
          reason: 'One source only. 16.7.1 is installed.',
        },
      ],
    },
  });
  assert.deepEqual(one.person, ['GitLab (CVE-2023-7028). One source only. 16.7.1 is installed.']);
  // The old page's rule for more than one: the count, never the list.
  const two = fromBridge('lab.csv', {
    itemCount: 2,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      register: [
        {
          outcome: 'person',
          name: 'openssl',
          cves: ['CVE-2022-3602', 'CVE-2023-0286'],
          reason: 'A person checks.',
        },
      ],
    },
  });
  assert.deepEqual(two.person, ['openssl (2 CVEs). A person checks.']);
});

test('LIVE: a notice that no reader could read is one item for a person, as the old page said (G41 M2 slice 2.4b)', () => {
  const row = fromBridge('chaser.txt', {
    itemCount: 0,
    match: { groups: [], notHere: [], needsPerson: [] },
    answers: [
      {
        file: 'chaser.txt',
        rows: [
          { outcome: 'person', name: 'The whole notice', cves: [], appliesTo: 'No CVE number was found.' },
        ],
        unread: 'No CVE number was found in this notice. A person reads it.',
      },
    ],
  });
  // The old review title was "🙋 1 item needs a person", and its "unread" line named the file: the console says the same.
  assert.equal(row.state, 'person');
  assert.equal(row.stateText, 'A person reads it');
  assert.deepEqual(row.person, ['chaser.txt: A person reads it.']);
  assert.deepEqual(row.answers, { fix: 0, hosted: 0, notOurs: 0, person: 1 });
  // Fixed words and a plain name only: the agent's own text and a path never reach the row.
  assert.equal(json(row).includes('No CVE number was found'), false);
  const path = fromBridge('a.txt', {
    itemCount: 0,
    match: { groups: [], notHere: [], needsPerson: [] },
    answers: [{ file: '/Users/mei/private/a.txt', rows: [], unread: 'A person reads it.' }],
  });
  assert.deepEqual(path.person, ['A notice: A person reads it.']);
  assert.equal(json(path).includes('/Users/mei'), false);
});

test('LIVE: the four answers, the handled rows and the same notice are on the row, as the old review card showed them', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 6,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      handled: [
        {
          pkg: 'glibc',
          cves: ['CVE-2024-1111'],
          servers: ['srv-1', 'srv-2'],
          at: '2026-11-10T03:00:00Z',
          entryId: 'l-9',
        },
      ],
    },
    answers: [
      {
        file: 'lab.csv',
        rows: [
          { outcome: 'fix', name: 'curl', cves: ['CVE-2023-38545'], appliesTo: '2 servers: srv-1, srv-2.' },
          { outcome: 'fix', name: 'vim', cves: ['CVE-2024-2222'], appliesTo: '1 server: srv-1.' },
          { outcome: 'hosted', name: 'openssl', cves: [], appliesTo: 'A product we run.' },
          { outcome: 'not-ours', name: 'nginx', cves: [], appliesTo: 'No server has it.' },
          {
            outcome: 'person',
            name: 'kernel',
            cves: ['CVE-2024-3333'],
            appliesTo: 'srv-1: it needs a restart.',
          },
          {
            outcome: 'handled',
            name: 'glibc',
            cves: ['CVE-2024-1111'],
            appliesTo: '2 servers: srv-1, srv-2.',
            entryId: 'l-9',
          },
        ],
      },
    ],
  });
  assert.deepEqual(row.answers, { fix: 2, hosted: 1, notOurs: 1, person: 1 });
  assert.equal(row.handled?.length, 1);
  // The old review card's line, word for word: the package, its CVE numbers, the servers of that fix, and its day.
  assert.equal(row.handled[0], 'glibc (CVE-2024-1111) on 2 servers: handled before on 2026-11-10.');
});

test('LIVE: a notice read as the same advice says so, and an older bridge without answers does not crash', () => {
  const same = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
    answers: [
      {
        file: 'lab.csv',
        rows: [{ outcome: 'person', name: 'The whole notice', cves: [], appliesTo: 'No row could be read.' }],
        sameAs: {
          dropId: 'd-1',
          file: 'advisory-9.csv',
          at: '2026-11-01T03:00:00Z',
          reason: 'It names no CVE number.',
        },
      },
    ],
  });
  assert.equal(
    same.sameAs,
    'Read as the same advice as advisory-9.csv (2026-11-01). Its items were checked again.',
  );
  // Older bridge: no answers array at all. The row is as it was, with no answers key.
  const older = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
  });
  assert.equal('answers' in older, false);
  assert.equal(older.handled, undefined);
  assert.equal(older.sameAs, undefined);
});

test('LIVE: the hosted, not ours, second-source and unchecked rows are on the row, as the old review card showed them', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 4,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      register: [
        {
          outcome: 'hosted',
          name: 'gitlab',
          names: ['gitlab'],
          cves: ['CVE-2024-1111'],
          product: 'GitLab',
          reason: 'GitLab is hosted.',
        },
        {
          outcome: 'hosted',
          name: 'n8n',
          names: ['n8n'],
          cves: ['CVE-2024-2222'],
          product: 'n8n',
          reason: 'n8n is hosted.',
        },
        {
          outcome: 'not-ours',
          name: 'nginx',
          names: ['nginx'],
          cves: ['CVE-2024-3333'],
          reason: 'Not in the product register.',
          before: { dropId: 'd-1', file: 'earlier.csv', at: '2026-11-01T03:00:00Z' },
        },
      ],
      safeBecause: {
        'CVE-2024-4444': 'ALAS2023-2024-1 (Amazon) fixed in 1.2.3, installed 1.2.4, feed from 2026-11-13.',
      },
      safe: ['openssl (CVE-2024-4444)'],
      unchecked: ['curl (CVE-2024-5555)'],
    },
  });
  assert.deepEqual(row.register, [
    { outcome: 'hosted', name: 'GitLab', cves: ['CVE-2024-1111'], before: false },
    { outcome: 'hosted', name: 'n8n', cves: ['CVE-2024-2222'], before: false },
    { outcome: 'not-ours', name: 'nginx', cves: ['CVE-2024-3333'], before: true },
  ]);
  assert.deepEqual(row.safe, [
    'CVE-2024-4444: ALAS2023-2024-1 (Amazon) fixed in 1.2.3, installed 1.2.4, feed from 2026-11-13.',
  ]);
  assert.deepEqual(row.unchecked, ['curl (CVE-2024-5555)']);
});

test('LIVE: a bridge answer with none of those rows gives none of those keys', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
  });
  for (const key of ['register', 'safe', 'unchecked']) assert.equal(key in row, false, key);
});

test('LIVE: a register name that could be a path leaves no path in the row', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      register: [
        {
          outcome: 'hosted',
          name: '/Users/mei/private/product.json',
          names: ['/Users/mei/private/product.json'],
          cves: ['CVE-2024-6666'],
          reason: 'See /Users/mei/private/notes.txt.',
        },
      ],
    },
  });
  assert.equal(json(row).includes('/Users/mei'), false);
  assert.equal(row.register?.[0].name, 'a product');
  assert.deepEqual(row.register?.[0].cves, ['CVE-2024-6666']);
});

test('LIVE: a row a second source closed names that source, as the old Security tab did', () => {
  // Goal 41, M2 slice 2.4a: the drawer says where a fixed version came from, and it is a link on the ALAS id.
  const why =
    'ALAS2023-2023-412 (Amazon) fixed in 8.3.0-1.amzn2023.0.2, installed 8.5.0, feed from 12 Nov 2026.';
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      safeBecause: { 'CVE-2023-38545': why },
    },
  });
  assert.deepEqual(row.safe, [`CVE-2023-38545: ${why}`]);
  // A notice with no row closed by a second source says nothing about one.
  const plain = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
  });
  assert.equal(plain.safe, undefined);
});

test('LIVE: a notice’s own free text and paths never reach the row', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      handled: [
        {
          pkg: 'glibc',
          cves: ['CVE-2024-4444'],
          servers: ['srv-1'],
          at: '2026-11-10T03:00:00Z',
          entryId: 'l-1',
        },
      ],
    },
    answers: [
      {
        file: 'lab.csv',
        unread: '/home/mei/private/model-notice.csv cannot be read',
        rows: [
          {
            outcome: 'handled',
            name: '/home/mei/private/model.csv',
            cves: ['CVE-2024-4444'],
            appliesTo: 'See /home/mei/private/notes.txt for the quote.',
            entryId: 'l-1',
          },
        ],
      },
    ],
  });
  assert.equal(json(row).includes('/home/mei'), false);
  assert.equal(json(row).includes('cannot be read'), false);
  assert.equal(json(row).includes('for the quote'), false);
  assert.match(row.handled?.[0] ?? '', /CVE-2024-4444/);
});

test('LIVE: a product name with spaces stays, and a relative or Windows path is "a product"', () => {
  const entry = (name: string, cve: string) => ({
    outcome: 'hosted',
    name,
    names: [name],
    cves: [cve],
    reason: 'Hosted.',
  });
  const row = fromBridge('lab.csv', {
    itemCount: 3,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      register: [
        entry('GitLab Runner', 'CVE-2024-1001'),
        entry('C:/Users/mei/x', 'CVE-2024-1002'),
        entry('a/b/c', 'CVE-2024-1003'),
      ],
    },
  });
  assert.deepEqual(
    row.register?.map((r) => r.name),
    ['GitLab Runner', 'a product', 'a product'],
  );
});

test('LIVE: a server that the scanner has not caught up with is said on the row, as the old page said it', () => {
  // Goal 41, slice 2.2f: the old notices step waited while the scanner was behind. The drawer needs the same signal,
  // so a lab test reads the notice again instead of failing on a person row that will close by itself.
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [
        {
          server: 'srv-a',
          pkg: 'curl',
          cves: ['CVE-2024-1111'],
          reason: 'The notice asks for a newer version than the server has.',
        },
      ],
      scannerBehind: true,
    },
  });
  assert.equal(row.behind, true);
  const plain = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
  });
  assert.equal(plain.behind, undefined);
});

test('LIVE: a product at or above the fixed version is "no action", with the register’s own sentence', () => {
  // Goal 41, M2 slice 2.4c: the old page's "no action" box (a product we run, at or above the fixed version).
  const row = fromBridge('mongodb-notice.txt', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      current: [
        {
          outcome: 'safe',
          name: 'mongodb',
          names: ['mongodb'],
          cves: ['CVE-2024-1351'],
          product: 'MongoDB',
          reason:
            'We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line. No action is needed. Owner: Data platform team.',
        },
      ],
    },
  });
  assert.deepEqual(row.current, [
    {
      name: 'MongoDB',
      cves: ['CVE-2024-1351'],
      reason:
        'We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line. No action is needed. Owner: Data platform team.',
    },
  ]);
  // A notice with no such row says nothing about one, and a name that could be a path leaves no path in the row.
  const plain = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [], notHere: [], needsPerson: [] },
  });
  assert.equal('current' in plain, false);
  const hidden = fromBridge('lab.csv', {
    itemCount: 1,
    match: {
      groups: [],
      notHere: [],
      needsPerson: [],
      current: [
        {
          outcome: 'safe',
          name: '/Users/mei/private/product.json',
          names: ['/Users/mei/private/product.json'],
          cves: ['CVE-2024-6666', 'not-a-cve'],
          reason: 'It is at or above the fixed version.',
        },
      ],
    },
  });
  assert.equal(json(hidden).includes('/Users/mei'), false);
  assert.deepEqual(hidden.current?.[0], {
    name: 'a product',
    cves: ['CVE-2024-6666'],
    reason: 'It is at or above the fixed version.',
  });
});

test('the reply of a notice equals replyFor and clockFor on the same log, and a signed-out reader is refused', async () => {
  // Goal 42, M1 slice 1.1: the reply page is the old page's functions on the Audit log (FUTURE rows 45 and 50).
  const at = '2026-11-16T01:00:00.000Z';
  const base = { at, kind: 'drop' as const, mode: 'MOCK' as const, who: 'Ben Tan', outcome: '' };
  const entries: LedgerEntry[] = [
    {
      ...base,
      id: 'd-1',
      what: 'critical-notice.csv',
      answers: [
        {
          file: 'critical-notice.csv',
          rows: [
            {
              outcome: 'fix',
              name: 'kernel',
              cves: ['CVE-2025-38352'],
              appliesTo: '1 server: srv-a. Fix: kernel 6.1.10, with a restart.',
            },
          ],
          critical: [{ cve: 'CVE-2025-38352', why: 'exploited', since: '2025-09-29' }],
        },
      ],
    },
    {
      ...base,
      id: 'd-2',
      what: 'advisory-sample.csv',
      answers: [
        {
          file: 'advisory-sample.csv',
          rows: [
            {
              outcome: 'hosted',
              name: 'Confluence',
              cves: ['CVE-2023-2222'],
              appliesTo: 'It is run by another team.',
            },
          ],
        },
      ],
    },
  ];
  const source = { rev: () => 'test', entries: () => entries };
  const s = server('MOCK', undefined, undefined, [noticeModule(source)]);
  const now = new Date('2026-11-16T02:00:00.000Z');
  const read = (query: string, who?: string) =>
    s.call(`/v1/notice/reply${query}`, who ? { ...PAGE, 'x-df-person': encodeURIComponent(who) } : {});
  const query = (drop: string, file: string) =>
    `?drop=${drop}&file=${file}&now=${encodeURIComponent(now.toISOString())}`;

  // A signed-out reader: the same refusal as the other person-only reads of a notice.
  assert.equal((await read(query('d-1', 'critical-notice.csv'))).status, 403);

  const answered = await read(query('d-1', 'critical-notice.csv'), 'Ben Tan');
  assert.equal(answered.status, 200);
  // The wire drops the `undefined` values of an optional field (a notice with no approval), as JSON does.
  const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  const body = (await answered.json()) as ReturnType<typeof replyAnswer>;
  assert.deepEqual(body, wire(replyAnswer(entries, 'd-1', 'critical-notice.csv', now)));
  assert.deepEqual(body?.reply, wire(replyFor(entries, 'd-1', 'critical-notice.csv')));
  assert.deepEqual(body?.clock, wire(clockFor(entries, 'd-1', 'critical-notice.csv', now)));
  assert.equal(body?.clock?.reply.state, 'running');
  assert.equal(body?.clock?.fix.state, 'running');

  // A notice that is not critical has no clock; a drop or file that the log does not have is a 404.
  const plain = await read(query('d-2', 'advisory-sample.csv'), 'Ben Tan');
  assert.equal(plain.status, 200);
  const plainBody = (await plain.json()) as ReturnType<typeof replyAnswer>;
  assert.deepEqual(plainBody?.reply, wire(replyFor(entries, 'd-2', 'advisory-sample.csv')));
  assert.equal(plainBody?.clock, null);
  assert.equal((await read(query('d-1', 'other.csv'), 'Ben Tan')).status, 404);
  assert.equal((await read(query('nope', 'critical-notice.csv'), 'Ben Tan')).status, 404);
});
