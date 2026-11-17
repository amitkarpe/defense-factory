import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explainNotice } from './explain.ts';
import type { NoticeRow } from './notice.ts';

const row = (over: Partial<NoticeRow> = {}): NoticeRow => ({
  id: 'advisory-sample.csv',
  order: 0,
  state: 'fixes',
  stateText: 'Fixes found',
  items: 2,
  fixes: [
    { pkg: 'openssl', fixedVersion: '3.0.7', urgency: 'soon', servers: 2, cves: 'CVE-2023-1111', critical: '' },
  ],
  servers: 2,
  notHere: [],
  problems: [],
  person: [],
  ...over,
});

test('explain uses only the fields on the row and adds no other fact', () => {
  const words = explainNotice(row());
  assert.match(words, /advisory-sample\.csv/);
  assert.match(words, /Fixes found/);
  assert.match(words, /openssl → 3.0\.7/);
  assert.match(words, /CVE-2023-1111/);
  assert.doesNotMatch(words, /Bedrock|knowledge base|chat/);
  const bare = explainNotice(row({ fixes: [], items: 0, servers: 0, stateText: 'Nothing to fix' }));
  assert.doesNotMatch(bare, /openssl|CVE-/);
  assert.match(bare, /Nothing to fix/);
});
