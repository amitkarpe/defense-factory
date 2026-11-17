import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explainNotice, NO_ROWS, viewerOf, type Reading, type Viewer } from './explain.ts';
import type { NoticeRow } from './notice.ts';

const row = (over: Partial<NoticeRow> = {}): NoticeRow => ({
  id: 'advisory-sample.csv',
  order: 0,
  state: 'fixes',
  stateText: 'Fixes found',
  items: 2,
  fixes: [
    {
      pkg: 'openssl',
      fixedVersion: '3.0.7',
      urgency: 'soon',
      servers: 2,
      cves: 'CVE-2023-1111',
      critical: '',
    },
  ],
  servers: 2,
  notHere: [],
  problems: [],
  person: [],
  ...over,
});
const explain = (r: NoticeRow, viewer: Viewer = 'asks'): Reading[] => explainNotice(r, viewer).parts;
const all = (parts: Reading[]): string =>
  parts.map((part) => `${part.label}: ${part.lines.join(' ')}`).join(' ');
const labels = (parts: Reading[]): string[] => parts.map((part) => part.label);
const part = (parts: Reading[], label: Reading['label']): string =>
  parts.find((p) => p.label === label)?.lines.join(' ') ?? '';

test('every field of the row is said, and a word from another row is not', () => {
  const a = row({
    id: 'A-FILE.csv',
    stateText: 'A-STATE',
    notHere: ['A-NOTHERE'],
    person: ['A-PERSON'],
    problems: ['A-PROBLEM'],
    handled: ['A-HANDLED'],
    sameAs: 'A-SAMEAS',
    safe: ['A-SAFE'],
    answers: { fix: 11, hosted: 12, notOurs: 13, person: 14 },
    fixes: [
      {
        pkg: 'A-PKG',
        fixedVersion: 'A-VER',
        urgency: 'urgent',
        servers: 3,
        cves: 'A-CVE',
        critical: 'A-CRITICAL.',
      },
    ],
  });
  const b = row({ id: 'B-FILE.csv', stateText: 'B-STATE', fixes: [] });
  const words = all(explain(a));
  for (const mark of [
    'A-FILE',
    'A-STATE',
    'A-NOTHERE',
    'A-PERSON',
    'A-PROBLEM',
    'A-HANDLED',
    'A-SAMEAS',
    'A-SAFE',
    'A-PKG',
    'A-VER',
    'A-CVE',
    'A-CRITICAL',
  ])
    assert.ok(words.includes(mark), `${mark} is said`);
  assert.match(words, /fix 11, hosted 12, not ours 13, needs a person 14/);
  assert.doesNotMatch(words, /B-FILE|B-STATE/);
  assert.doesNotMatch(all(explain(b)), /A-/);
  assert.doesNotMatch(words, /Bedrock|knowledge base|chat/);
});

test('a missing field shows nothing in its place', () => {
  const bare = explain(
    row({ fixes: [], items: 1, servers: 0, state: 'nothing', stateText: 'Nothing to fix' }),
  );
  assert.deepEqual(labels(bare), ['What', 'Next step']);
  const words = all(bare);
  assert.doesNotMatch(words, /openssl|CVE-|Handled before|two approvals|second source|A person checks/);
  assert.match(words, /Nothing to fix/);
  assert.match(words, /No action is needed/);
  // The Why part appears only when the row gives a reason.
  assert.ok(!labels(explain(row())).includes('Why'));
});

test('a critical fix says it needs two approvals, and an ordinary one does not', () => {
  const critical = row({
    fixes: [
      {
        pkg: 'curl',
        fixedVersion: '8.4.0',
        urgency: 'urgent',
        servers: 1,
        cves: 'CVE-2023-38545',
        critical: 'CVE-2023-38545 is rated critical.',
      },
    ],
  });
  const withIt = explain(critical);
  assert.match(all(withIt), /is rated critical\. A critical fix needs two approvals/);
  assert.match(part(withIt, 'Next step'), /second manager/);
  assert.doesNotMatch(all(explain(row())), /two approvals|second manager/);
});

test('the next step follows the state: fixes, a person, nothing, and a scanner that is behind', () => {
  assert.match(all(explain(row())), /Ask to fix\. A manager decides in Approvals\./);
  const person = explain(
    row({
      fixes: [],
      servers: 0,
      state: 'person',
      stateText: 'A person reads it',
      person: ['srv-a: check curl'],
    }),
  );
  assert.match(all(person), /A person checks: srv-a: check curl/);
  assert.match(all(person), /A person reads the rows marked for a person and decides\. Nothing runs\./);
  assert.match(all(explain(row({ behind: true }))), /Read the notice again in a few minutes/);
});

test('the counts read right: 1 server, not 1 servers', () => {
  const one = all(
    explain(
      row({
        items: 1,
        servers: 1,
        fixes: [
          { pkg: 'zlib', fixedVersion: '1.3', urgency: 'soon', servers: 1, cves: 'CVE-1', critical: '' },
        ],
      }),
    ),
  );
  assert.match(one, /1 row read; 1 server needs a fix\./);
  assert.match(one, /on 1 server\./);
  assert.doesNotMatch(one, /1 servers|1 rows/);
  assert.match(all(explain(row())), /2 rows read; 2 servers need a fix\./);
});

test('What is one line for each fact, not one run-on line', () => {
  const what = explain(row()).find((p) => p.label === 'What')!;
  assert.ok(what.lines.length >= 3, 'the id, the counts and each fix have a line of their own');
  assert.match(what.lines[0], /^advisory-sample\.csv: Fixes found\.$/);
  assert.ok(
    what.lines.every((line) => !line.includes('. ') || line.includes('→')),
    'no line holds two sentences',
  );
});

test('Why only holds real reasons: answers, handled before and the same notice are What', () => {
  const r = row({
    state: 'nothing',
    stateText: 'Nothing to fix',
    fixes: [],
    servers: 0,
    answers: { fix: 0, hosted: 1, notOurs: 2, person: 0 },
    handled: ['vim (CVE-1) on 2 servers: handled before on 2026-11-10.'],
    sameAs: 'Read as the same advice as an earlier file.',
    safe: ['CVE-2: closed'],
  });
  const parts = explain(r);
  assert.ok(!labels(parts).includes('Why'));
  assert.match(part(parts, 'What'), /The four answers: fix 0, hosted 1, not ours 2/);
  assert.match(part(parts, 'What'), /handled before on 2026-11-10/);
  assert.doesNotMatch(part(parts, 'What'), /Handled before: .*handled before/);
  assert.match(part(parts, 'What'), /same advice as an earlier file/);
  assert.match(part(parts, 'What'), /Closed by a second source: CVE-2: closed/);
  // A person row and a problem are reasons.
  assert.deepEqual(labels(explain(row({ person: ['x: y'] }))), ['What', 'Why', 'Next step']);
  assert.match(part(explain(row({ problems: ['file: bad'] })), 'Why'), /file: bad/);
});

test('the next step fits the reader: ask, pick a person, or sign in', () => {
  assert.match(part(explain(row(), 'asks'), 'Next step'), /^Ask to fix\. A manager decides in Approvals\.$/);
  assert.match(
    part(explain(row(), 'sample-reader'), 'Next step'),
    /^Pick a person in the header to ask to fix\./,
  );
  assert.match(part(explain(row(), 'live-reader'), 'Next step'), /^Sign in to ask to fix\./);
  assert.equal(viewerOf(true, true), 'asks');
  assert.equal(viewerOf(false, true), 'live-reader');
  assert.equal(viewerOf(false, false), 'sample-reader');
  assert.equal(viewerOf(true, true, true), 'pilot-reader');
  assert.match(part(explain(row(), 'pilot-reader'), 'Next step'), /^Pilot mode only reads/);
});

test('a file with 0 rows says to drop it again as CSV, Excel or JSON, not "A person reads the rows"', () => {
  const txt = explain(
    row({
      id: 'docker-notice.txt',
      state: 'person',
      stateText: 'A person reads it',
      items: 0,
      fixes: [],
      servers: 0,
      problems: ['docker-notice.txt: text in the lab'],
    }),
  );
  assert.match(part(txt, 'What'), /0 rows read/);
  assert.match(part(txt, 'Next step'), new RegExp(NO_ROWS.replace('.', '\\.')));
  assert.match(NO_ROWS, /CSV, Excel or JSON/);
  assert.doesNotMatch(all(txt), /A person reads the rows/);
});

test('the answer says it was written from the fields', () => {
  assert.equal(explainNotice(row(), 'asks').by, 'fields');
});
