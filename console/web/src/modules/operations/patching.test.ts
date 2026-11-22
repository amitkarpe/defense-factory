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
