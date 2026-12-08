// Goal G M1 (#545): a source that was not read says so on every patch row (what the rows show when read is proved in the browser, operations.spec.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { patchingFacts } from './patching.ts';

const rowsOf = (p: ReturnType<typeof sampleOps.patching>) => {
  const f = patchingFacts(p);
  return f.panels.flatMap((x) => x.rows).filter((r) => r.id.startsWith('sample-'));
};

test('an answer with no intel list says "not read" on every patch row', () => {
  const { intel: _gone, ...bare } = sampleOps.patching();
  const rows = rowsOf(bare);
  assert.ok(rows.length > 0);
  for (const r of rows.filter((x) => x.text.includes('SAMPLE-CVE')))
    assert.ok(r.text.includes('CISA list not read · EPSS not read'), r.text);
});

// Goal I M3 (#556): a deferral is read against the row as it is now. It never changes the call word.
test('a standing deferral shows on its row, keeps the call word, and reopens when the evidence changes', () => {
  const p = {
    ...sampleOps.patching(),
    missing: [
      {
        name: 'sample-zlib',
        version: '1.2.13-1',
        severity: 'Medium',
        security: true,
        cves: ['CVE-2026-0101'],
        servers: ['sample-server-a'],
      },
    ],
    intel: [
      {
        cve: 'CVE-2026-0101',
        kev: { state: 'not-listed' },
        epss: { state: 'scored', score: 0.002, percentile: 0.1, date: '2026-11-22' },
      },
    ],
  } as ReturnType<typeof sampleOps.patching>;
  const now = new Date('2026-11-23T00:00:00Z');
  const row = (deferrals: { data: never[] } | null, patching = p) =>
    patchingFacts(patching, now, deferrals)
      .panels.flatMap((x) => x.rows)
      .find((r) => r.id === 'sample-zlib 1.2.13-1')!;
  const plain = row(null);
  assert.equal(plain.call, 'defer');
  assert.equal(plain.defer?.canDefer, true);
  const kept = {
    id: 'a'.repeat(32),
    key: plain.defer!.key,
    label: 'sample-zlib 1.2.13-1',
    reason: 'Window next week.',
    until: '2026-11-29T00:00:00.000Z',
    recordedBy: 'Ben Tan',
    recordedAt: '2026-11-22T00:00:00Z',
    endedAt: null,
    endedBy: null,
    endNote: null,
    evidence: plain.defer!.evidence,
  };
  const standing = row({ data: [kept] as never[] });
  assert.equal(standing.call, 'defer');
  assert.equal(standing.deferState, 'standing');
  assert.ok(
    standing.text.startsWith('Deferred until 2026-11-29 by Ben Tan: Window next week.'),
    standing.text,
  );
  // The day passes.
  const late = patchingFacts(p, new Date('2026-11-30T00:00:00Z'), { data: [kept] as never[] } as never)
    .panels.flatMap((x) => x.rows)
    .find((r) => r.id === 'sample-zlib 1.2.13-1')!;
  assert.equal(late.deferState, 'reopened');
  assert.ok(late.text.startsWith('Reopened: the wait ended on 2026-11-29'), late.text);
  // The rating is raised.
  const raised = row(
    { data: [kept] as never[] },
    { ...p, missing: [{ ...p.missing[0], severity: 'Critical' }] },
  );
  assert.equal(raised.deferState, 'reopened');
  assert.ok(raised.text.startsWith('Reopened: the evidence changed'), raised.text);
  assert.notEqual(raised.call, 'defer');
});

// Goal P (#593): a row shows its verdict and its owner; an owner list that was not read is never "no owner".
test('a missing patch shows its verdict, five answers and its owner', () => {
  const p = sampleOps.patching();
  const rows = (owners?: { data: never[] } | null) =>
    patchingFacts(p, new Date('2026-11-23T00:00:00Z'), null, owners)
      .panels.flatMap((x) => x.rows)
      .filter((r) => r.review);
  const [first] = rows(null);
  assert.equal(first.review!.verdict, 'confirmed');
  assert.equal(first.review!.card.length, 5);
  assert.match(first.text, /Confirmed · Owner not read/);
  assert.match(rows({ data: [] })[0].text, /Confirmed · No owner picked here/);
  const picked = { key: first.review!.key, owner: 'Mei Lin' };
  assert.match(rows({ data: [picked] as never[] })[0].text, /Owner: Mei Lin/);
});
