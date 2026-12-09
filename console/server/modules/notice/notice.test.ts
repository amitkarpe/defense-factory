// Safety rule (docs/TESTING.md): Redaction: a notice text or path never reaches the row; the file limits stay.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// The Notice module (docs/foundation/M2.md, slice 4). The old side is the old page's own sample-mode drop
// (app/src/backend.ts, sampleBackend), on every sample notice. Then the pasted notice, and LIVE.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import type { NoticeRow } from '../../../contract/notice.ts';
import { sampleBackend } from '../../../../app/src/backend.ts';
import { clockFor } from '../../../../app/src/core/critical.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { replyFor } from '../../../../app/src/core/notice.ts';
import { SAMPLE_SERVERS } from '../../../../app/src/core/samplenotice.ts';
import type { Page } from '../../kernel/list.ts';
import { fakeBridge, PAGE, post, server } from '../../test/app.ts';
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
  needsOf,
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

/** A row as JSON, for the checks that no text of the notice reached it. */
const json = (row: NoticeRow): string => JSON.stringify(row);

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

// Goal G M1 (#545): each fix carries the CISA list and EPSS of its CVE numbers.
const GROUP = {
  id: 'g1',
  pkg: 'openssl',
  fixedVersion: '3.2.2-1',
  urgency: 'soon',
  cves: ['CVE-2025-1111', 'CVE-2025-2222'],
  servers: [{ name: 'worker1' }],
  why: '',
};

test('LIVE: the intel of the bridge reaches each fix; a CVE it did not read is "not read", never "not listed"', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 2,
    match: { groups: [GROUP], notHere: [], needsPerson: [] },
    intel: [
      {
        cve: 'CVE-2025-1111',
        kev: { state: 'listed', since: '2025-09-04' },
        epss: { state: 'scored', score: 0.43, percentile: 0.98, date: '2026-11-21' },
      },
      { cve: 'CVE-2025-9999', kev: { state: 'not-listed' }, epss: { state: 'no-score' } }, // not a CVE of this fix
    ],
  });
  const intel = row.fixes[0].intel ?? [];
  assert.deepEqual(
    intel.map((i) => i.cve),
    ['CVE-2025-1111', 'CVE-2025-2222'],
  );
  assert.equal(intel[0].kev.state, 'listed');
  assert.deepEqual(intel[1], {
    cve: 'CVE-2025-2222',
    kev: { state: 'not-read' },
    epss: { state: 'not-read' },
  });
});

test('LIVE: an older bridge with no intel list leaves every source "not read"', () => {
  const row = fromBridge('lab.csv', {
    itemCount: 1,
    match: { groups: [GROUP], notHere: [], needsPerson: [] },
  });
  assert.ok(
    (row.fixes[0].intel ?? []).every((i) => i.kev.state === 'not-read' && i.epss.state === 'not-read'),
  );
});

test('MOCK: the sample notices show fixture intel on every fix, and one is on the CISA list', () => {
  const rows = sampleNotices().map((f, order) => readNotice(f.name, f.text, order));
  const fixes = rows.flatMap((r) => r.fixes);
  assert.ok(fixes.length > 0 && fixes.every((f) => f.intel && f.intel.length === f.cves.split(', ').length));
  assert.ok(fixes.some((f) => f.intel?.some((i) => i.cve === 'CVE-2026-14457' && i.kev.state === 'listed')));
});

test('a name that may not be shown gets no card, so no answer of one product shows on another', () => {
  const row = (name: string) => ({
    outcome: 'person' as const,
    name,
    names: [name],
    cves: ['CVE-2026-0001'],
    reason: 'r',
  });
  const found = needsOf({
    groups: [],
    needsPerson: [],
    notHere: [],
    register: [row('vendor/widget-a'), row('vendor/widget-b'), row('Widget')],
  });
  assert.deepEqual([found.needs?.map((n) => n.name), found.needsTotal], [['Widget'], 3]);
});
