import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explainNotice, type Reading } from './explain.ts';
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
const all = (parts: Reading[]): string => parts.map((part) => `${part.label}: ${part.text}`).join(' ');
const labels = (parts: Reading[]): string[] => parts.map((part) => part.label);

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
  const words = all(explainNotice(a));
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
  assert.doesNotMatch(all(explainNotice(b)), /A-/);
  assert.doesNotMatch(words, /Bedrock|knowledge base|chat/);
});

test('a missing field shows nothing in its place', () => {
  const bare = explainNotice(
    row({ fixes: [], items: 0, servers: 0, state: 'nothing', stateText: 'Nothing to fix' }),
  );
  assert.deepEqual(labels(bare), ['What', 'Next step']);
  const words = all(bare);
  assert.doesNotMatch(words, /openssl|CVE-|Handled before|two approvals|second source|A person checks/);
  assert.match(words, /Nothing to fix/);
  assert.match(words, /No action is needed/);
  // The Why part appears only when the row gives a reason.
  assert.ok(!labels(explainNotice(row())).includes('Why'));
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
  const withIt = explainNotice(critical);
  assert.match(all(withIt), /is rated critical\. A critical fix needs two approvals/);
  assert.match(withIt.find((p) => p.label === 'Next step')!.text, /second manager/);
  assert.doesNotMatch(all(explainNotice(row())), /two approvals|second manager/);
});

test('the next step follows the state: fixes, a person, nothing, and a scanner that is behind', () => {
  assert.match(all(explainNotice(row())), /Ask to fix\. A manager decides in Approvals\./);
  const person = explainNotice(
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
  assert.match(all(explainNotice(row({ behind: true }))), /Read the notice again in a few minutes/);
});

test('the counts read right: 1 server, not 1 servers', () => {
  const one = all(
    explainNotice(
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
  assert.match(all(explainNotice(row())), /2 rows read; 2 servers need a fix\./);
});
