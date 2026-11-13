// M3 slice 2: the lab's log in the console's database. Totals, order and every line equal the fold of the log.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { foldLog, type LedgerEntry, type LogLine } from '../../../../app/src/core/ledger.ts';
import { ROOT } from '../../../contract/source.ts';
import { tempFolder, tempStore } from '../../test/store.ts';
import { auditModule } from './index.ts';
import { compareLog, importLog, storedLog } from './ledger.ts';
import { mockText } from './mock.ts';

const entry = (n: number, at: string, more: Partial<LedgerEntry> = {}): LogLine => ({
  type: 'entry',
  entry: {
    id: `l-${n}`,
    at,
    kind: 'drop',
    mode: 'LAB',
    who: 'Mei Lin',
    what: `n${n}`,
    outcome: 'Read.',
    ...more,
  },
});
const text = (lines: (LogLine | string)[]) =>
  lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n';
const T = (m: number) => new Date(Date.UTC(2026, 10, 1) + m * 60_000).toISOString();

const FIXTURES: Record<string, string> = {
  'an empty log': '',
  'the mock log, 3,000 lines with patches': mockText(3000),
  'patches: the first end stays, a patch for a line that is not there is dropped': text([
    entry(1, T(1)),
    { type: 'patch', id: 'l-1', patch: { outcome: 'Fixed.', ended: T(2) } },
    { type: 'patch', id: 'l-1', patch: { outcome: 'Checked again.', ended: T(9) } },
    { type: 'patch', id: 'l-404', patch: { outcome: 'Nobody.' } },
  ]),
  'lines with the same time keep the order of the file': text([
    entry(3, T(5)),
    entry(1, T(5)),
    entry(2, T(5)),
    entry(4, T(1)),
    entry(5, T(9)),
  ]),
  'a damaged line and a line written twice': text([
    entry(1, T(1)),
    '{"type":"entry","entry":',
    'not json',
    entry(2, T(2)),
    entry(1, T(3), { outcome: 'Written again.' }),
  ]),
};

const store = () => tempStore('LIVE', [auditModule()]);

for (const [name, log] of Object.entries(FIXTURES)) {
  test(`import: ${name}`, () => {
    const s = store();
    const first = s.tx((tx) => importLog(tx, log));
    assert.equal(first.total, foldLog(log).length);
    assert.equal(first.added, first.total);
    assert.deepEqual(compareLog(s.read, log), []);
    assert.deepEqual(storedLog(s.read), foldLog(log));
    // A second import of the same log adds and changes nothing.
    assert.deepEqual(
      s.tx((tx) => importLog(tx, log)),
      { added: 0, changed: 0, removed: 0, total: first.total },
    );
  });
}

test('a log that grows: new lines are added, a patched line is changed, and the order still equals the fold', () => {
  const s = store();
  const before = text([entry(1, T(1)), entry(2, T(5))]);
  s.tx((tx) => importLog(tx, before));
  const after =
    before +
    text([entry(3, T(5)), { type: 'patch', id: 'l-1', patch: { outcome: 'Fixed.' } }, entry(4, T(2))]);
  assert.deepEqual(
    s.tx((tx) => importLog(tx, after)),
    { added: 2, changed: 1, removed: 0, total: 4 },
  );
  assert.deepEqual(compareLog(s.read, after), []);
  // A database that differs from the log is named.
  assert.match(compareLog(s.read, before)[0], /4 lines; the log has 2/);
  // Another log in its place (slice 3): the database follows it. Two lines go, and line 1 loses its patch.
  assert.deepEqual(
    s.tx((tx) => importLog(tx, before)),
    { added: 0, changed: 1, removed: 2, total: 2 },
  );
  assert.deepEqual(compareLog(s.read, before), []);
});

test('cli.ts import: LIVE only, the log is read and not written, and a second run adds nothing', () => {
  const dir = tempFolder();
  const log = join(dir, 'ledger.jsonl');
  writeFileSync(log, FIXTURES['the mock log, 3,000 lines with patches']);
  const run = (mode: string) =>
    execFileSync(process.execPath, ['console/server/cli.ts', 'import'], {
      cwd: ROOT,
      env: {
        ...process.env,
        DF_CONSOLE_MODE: mode,
        DF_CONSOLE_DIR: join(dir, 'console'),
        DF_LEDGER_FILE: log,
      },
      encoding: 'utf8',
      stdio: 'pipe',
    });
  const n = foldLog(FIXTURES['the mock log, 3,000 lines with patches']).length;
  assert.equal(
    run('LIVE').trim(),
    `ok: ${n} log lines in the database (${n} added, 0 changed, 0 removed). They equal the log.`,
  );
  assert.equal(
    run('LIVE').trim(),
    `ok: ${n} log lines in the database (0 added, 0 changed, 0 removed). They equal the log.`,
  );
  assert.throws(() => run('MOCK'), /LIVE database only/);
});
