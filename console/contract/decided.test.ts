import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cvesOfNotice } from './decided.ts';
import type { NoticeRow } from './notice.ts';

test('Goal Q (#594): a notice looks up every CVE number it names, also those of the register only', () => {
  const row = {
    fixes: [{ cves: 'CVE-2026-1000' }],
    person: ['web-1: CVE-2026-1001'],
    register: [{ outcome: 'hosted', name: 'Some service', cves: ['CVE-2026-4000'], before: false }],
    safe: ['CVE-2026-1002: not installed'],
  } as unknown as NoticeRow;
  assert.deepEqual(cvesOfNotice(row), ['CVE-2026-1000', 'CVE-2026-4000', 'CVE-2026-1001', 'CVE-2026-1002']);
});
