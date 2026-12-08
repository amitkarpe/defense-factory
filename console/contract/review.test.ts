// Goal P (#593): a notice is never "Not actionable" while something in it waits for a person.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NoticeRow } from './notice.ts';
import { noticeReviews, noticeVerdict } from './review.ts';

const row = (over: Partial<NoticeRow> = {}): NoticeRow => ({
  id: 'n.csv',
  order: 0,
  state: 'nothing',
  stateText: 'Nothing to fix',
  items: 2,
  fixes: [],
  servers: 0,
  notHere: [],
  problems: [],
  person: [],
  ...over,
});
const fix = {
  pkg: 'zlib',
  fixedVersion: '1.2',
  urgency: 'soon' as const,
  servers: 1,
  on: ['web-1'],
  cves: '',
  critical: '',
};

test('one verdict for a notice, and one review for each fix and finding with no fix', () => {
  assert.equal(noticeVerdict(row()), 'not-actionable');
  assert.equal(noticeVerdict(row({ items: 0 })), 'needs-review');
  assert.equal(noticeVerdict(row({ fixes: [fix] })), 'confirmed');
  for (const waits of [
    { person: ['web-1: x'] },
    { fromFile: true as const },
    { state: 'person' as const },
    { answers: { fix: 0, hosted: 0, notOurs: 0, person: 1 } },
    { problems: ['no row'] },
    { unchecked: ['x'] },
    { behind: true },
    { register: [{ outcome: 'hosted' as const, name: 'x', cves: [], before: false }] },
  ])
    assert.equal(noticeVerdict(row(waits)), 'needs-review', Object.keys(waits)[0]);
  assert.equal(noticeReviews(row({ fixes: [fix], fromFile: true }))[0].verdict, 'needs-review');
  assert.equal(noticeReviews(row({ fixes: [{ ...fix, on: undefined }] }))[0].verdict, 'needs-review');
  const [review] = noticeReviews(row({ fixes: [fix] }));
  assert.equal(review.key, 'fix:zlib@1.2');
  assert.equal(review.card[0].answer, 'not known');
  // "urgent" is a call to hurry, not the source's rating.
  assert.equal(noticeReviews(row({ fixes: [{ ...fix, urgency: 'urgent' }] }))[0].card[0].answer, 'not known');
});
