// Safety rule (docs/TESTING.md): never an all-clear for what cannot be read. A hosted or not-ours row that no person
// confirmed (before: false) is never "No action is needed"; ReadNotice asks for the confirmation of the same row.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explainNotice } from './explain.ts';
import type { NoticeRow } from './notice.ts';

const row = (before: boolean): NoticeRow => ({
  id: 'n1',
  order: 1,
  state: 'nothing',
  stateText: 'Nothing to do',
  items: 1,
  fixes: [],
  servers: 0,
  notHere: [],
  problems: [],
  person: [],
  register: [{ outcome: 'hosted', name: 'Confluence', cves: ['CVE-2026-1'], before }],
});
const next = (r: NoticeRow, viewer: 'asks' | 'pilot-reader' = 'asks') =>
  explainNotice(r, viewer)
    .parts.find((p) => p.label === 'Next step')
    ?.lines.join(' ') ?? '';

test('explainNotice: an unconfirmed hosted row asks for the confirmation, not "No action is needed"', () => {
  assert.match(next(row(false)), /A person confirms Confluence/);
  assert.doesNotMatch(next(row(false)), /No action is needed/);
});

test('explainNotice: no action when the row was confirmed before, and in pilot mode (it records nothing)', () => {
  assert.equal(next(row(true)), 'No action is needed.');
  assert.equal(next(row(false), 'pilot-reader'), 'No action is needed.');
});

test('explainNotice: a notice with no rows that the reader left to a person still says a person reads it', () => {
  const unread: NoticeRow = {
    ...row(true),
    state: 'person',
    items: 0,
    register: undefined,
    person: ['A person reads it'],
  };
  assert.match(next(unread), /A person reads the notice and decides/);
  assert.match(next(unread), /Drop it again as CSV, Excel or JSON/);
});

test('explainNotice: a scan answer that gave no rows says to run the scan again, a file that gave none says to drop it again', () => {
  const none: NoticeRow = {
    ...row(true),
    items: 0,
    problems: ['x.txt: The scan answer was cut short (no end line).'],
  };
  assert.match(
    next({ ...none, source: 'Trivy (open source) scan, not a notice file.' }),
    /Run the scan again\./,
  );
  assert.doesNotMatch(
    next({ ...none, source: 'Trivy (open source) scan, not a notice file.' }),
    /Drop it again/,
  );
  assert.match(next(none), /Drop it again as CSV, Excel or JSON\./);
});

test('explainNotice: a scan names what its row count is, a notice does not', () => {
  const what = (r: NoticeRow) =>
    explainNotice(r, 'asks')
      .parts.find((p) => p.label === 'What')
      ?.lines.join(' ') ?? '';
  assert.match(
    what({ ...row(true), source: 'Trivy (open source) scan, not a notice file.' }),
    /1 row read \(one per CVE\);/,
  );
  assert.doesNotMatch(what(row(true)), /per CVE/);
});
