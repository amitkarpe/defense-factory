// Safety rule (docs/TESTING.md): only a person with a write role records an answer; a confirm of an answer that is not
// there records nothing; a signed-out reader gets no sentence; a new database shows what the log holds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteOfAnswer, type AnswerFact, type AnswerRecord } from '../../../../app/src/core/personAnswer.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { PAGE, post, server } from '../../test/app.ts';
import type { Source } from '../audit/api.ts';
import { ownersModuleOf } from '../owners/index.ts';
import { answersModuleOf } from './index.ts';

const BEN = { ...PAGE, 'x-df-person': 'Ben Tan' };
const record: AnswerRecord = {
  product: 'SampleProduct',
  cves: ['CVE-2026-0001'],
  label: 'SampleProduct (CVE-2026-0001)',
  reason: 'planned',
  sentence: 'The change is booked.',
  days: 30,
  on: [],
};
let made = 0;
const send = (s: ReturnType<typeof server>, headers: Record<string, string>, input: unknown) =>
  s.call(
    '/v1/answers/commands/record',
    { ...headers, 'idempotency-key': `answer-key-${String((made += 1)).padStart(12, '0')}` },
    post(JSON.stringify({ input })),
  );
const items = async <T>(s: ReturnType<typeof server>, path: string, headers = BEN) =>
  ((await (await s.call(path, headers)).json()) as { data: T[] }).data;
const logOf = (entries: LedgerEntry[]): Source => ({ rev: () => '1', entries: () => entries });

test('a person records an answer and confirms it; a reader records nothing and sees no sentence', async () => {
  const s = server('MOCK', undefined, undefined, [answersModuleOf(logOf([]))]);
  assert.equal((await send(s, PAGE, record)).status, 403);
  const r1 = await send(s, BEN, record);
  assert.equal(r1.status, 200, await r1.text());
  const [first] = await items<AnswerFact>(s, '/v1/answers/items');
  assert.deepEqual([first.who, first.sentence], ['Ben Tan', 'The change is booked.']);
  const [seen] = await items<AnswerFact>(s, '/v1/answers/items', PAGE as typeof BEN);
  assert.deepEqual([seen.product, seen.sentence], ['SampleProduct', '']);
  assert.equal((await send(s, BEN, { ...record, confirms: 'f'.repeat(32) })).status, 409);
  assert.equal((await send(s, BEN, { ...record, sentence: 'More.', confirms: first.id })).status, 409);
  assert.equal((await send(s, BEN, { ...record, confirms: first.id })).status, 200);
  assert.equal((await items<AnswerFact>(s, '/v1/answers/items')).length, 2);
});

test('an answer of a test run is left to the bridge to refuse, so a lab run can confirm it', async () => {
  const at = new Date().toISOString();
  const log = logOf([
    {
      id: 't1',
      at,
      mode: 'MOCK',
      kind: 'review-answer',
      who: 'TEST approval by agent, as Dana',
      approval: 'TEST',
      what: record.label,
      outcome: 'x',
      review: noteOfAnswer(record, 'd'.repeat(32), new Date()),
    },
  ]);
  const s = server('MOCK', undefined, undefined, [answersModuleOf(log)]);
  assert.equal((await send(s, BEN, { ...record, confirms: 'd'.repeat(32) })).status, 200);
});

test('a new database shows the owners and the answers that the log holds', async () => {
  const at = '2026-11-20T02:00:00.000Z';
  const base = { at, mode: 'MOCK' as const, who: 'Mei Lin', what: 'x', outcome: 'x' };
  const log = logOf([
    { ...base, id: 'a1', kind: 'review-answer', review: noteOfAnswer(record, 'b'.repeat(32), new Date(at)) },
    {
      ...base,
      id: 'o1',
      kind: 'owner-set',
      owner: { key: 'person:sample@CVE-2026-0001', label: 'Sample', owner: 'Mei Lin' },
    },
    // A line of the other mode says nothing here.
    {
      ...base,
      id: 'o2',
      mode: 'LAB',
      kind: 'owner-set',
      owner: { key: 'patch:zlib@1', label: 'z', owner: 'Mei Lin' },
    },
  ]);
  const s = server('MOCK', undefined, undefined, [ownersModuleOf(log), answersModuleOf(log)]);
  assert.deepEqual(
    (await items<{ key: string; owner: string }>(s, '/v1/owners/items')).map((o) => o.key),
    ['person:sample@CVE-2026-0001'],
  );
  assert.deepEqual(
    (await items<AnswerFact>(s, '/v1/answers/items')).map((a) => a.who),
    ['Mei Lin'],
  );
});
