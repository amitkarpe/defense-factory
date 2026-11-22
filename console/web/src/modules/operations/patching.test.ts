// Goal G M1 (#545): a missing patch's row says what the CISA list and EPSS say; a source that was not read says so.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sampleOps } from '../../../../../app/src/sampleOps.ts';
import { patchingFacts } from './patching.ts';

const rowsOf = (p: ReturnType<typeof sampleOps.patching>) => {
  const f = patchingFacts(p);
  return f.panels.flatMap((x) => x.rows).filter((r) => r.id.startsWith('sample-'));
};

test('MOCK: the sample patches show the intel line; the kernel is on the CISA list', () => {
  const rows = rowsOf(sampleOps.patching());
  const kernel = rows.find((r) => r.title.startsWith('sample-kernel'));
  assert.ok(kernel?.text.includes('On the CISA list since 12 Oct 2026'));
  assert.ok(kernel?.text.includes('EPSS 58%'));
});

test('an answer with no intel list says "not read" on every patch row', () => {
  const { intel: _gone, ...bare } = sampleOps.patching();
  const rows = rowsOf(bare);
  assert.ok(rows.length > 0);
  for (const r of rows.filter((x) => x.text.includes('SAMPLE-CVE')))
    assert.ok(r.text.includes('CISA list not read · EPSS not read'), r.text);
});
