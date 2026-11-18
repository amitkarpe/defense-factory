// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: state is durable and a change applies once.
// Durable state (docs/foundation/M1.md, section 4.4): the tests that need no second process.
// D1, D2, D5, D6, D10, D11, and A6. The tests that kill a server are in ../durable.test.ts.
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from '../../contract/source.ts';
import { tempFolder, tempStore } from '../test/store.ts';
import { append, EVENTS_HASH_SQL, EVENTS_SQL, eventProblems } from './audit.ts';
import { backupFile, checkFile, restoreFile } from './backup.ts';
import { openFiles, openReadOnly, openStore, privateFolder, realPath, storeFile } from './db.ts';
import { COMMANDS_SQL } from './journal.ts';
import { checksum, migrate, stepsFor, type Steps } from './migrate.ts';

const line = (n: number) => ({
  at: '2026-11-13T00:00:00.000Z',
  actor: { name: 'Test', role: 'system' },
  action: 'test.line',
  target: `line:${n}`,
  detail: { n },
});
const count = (read: { get: <T>(sql: string) => T | undefined }, table: string): number =>
  read.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)!.n;

test('D1: a second start on the same database changes nothing', () => {
  const dir = join(tempFolder(), 'data');
  const wanted = stepsFor([
    { id: 'notes', migrations: ['CREATE TABLE notes_text (t TEXT NOT NULL) STRICT'] },
  ]);
  const first = openStore({ dir, mode: 'MOCK' });
  assert.equal(migrate(first, wanted), 5, 'four steps of the kernel and one of the module');
  const recorded = first.read.all('SELECT * FROM migrations ORDER BY module, step');
  first.close();

  const second = openStore({ dir, mode: 'MOCK' });
  assert.equal(migrate(second, wanted), 0);
  assert.deepEqual(second.read.all('SELECT * FROM migrations ORDER BY module, step'), recorded);
  assert.equal(second.changes(), 0, 'the second start wrote no row');
  second.close();
});

test('D2: an edited step, and a database from newer code, stop the start and name the module and the step', () => {
  const steps = (...sql: string[]): Steps[] => stepsFor([{ id: 'notes', migrations: sql }]);
  const one = 'CREATE TABLE notes_text (t TEXT NOT NULL) STRICT';
  const two = 'CREATE TABLE notes_tags (t TEXT NOT NULL) STRICT';
  const store = tempStore();
  migrate(store, steps(one, two));
  const before = store.read.all('SELECT * FROM migrations ORDER BY module, step');

  assert.throws(
    () => migrate(store, steps(`${one} `, two)),
    /step 1 of the module "notes" was changed after it was applied/,
  );
  assert.throws(
    () => migrate(store, steps(one)),
    /step 2 of the module "notes".*this code ends at step 1.*newer than the code/,
  );
  assert.throws(() => migrate(store, stepsFor([])), /this code has no such module.*newer than the code/);
  // A refused start applied nothing, also not a new step that came with the bad one.
  assert.throws(
    () => migrate(store, steps(`${one} `, two, 'CREATE TABLE notes_more (t TEXT) STRICT')),
    /changed/,
  );
  assert.deepEqual(store.read.all('SELECT * FROM migrations ORDER BY module, step'), before);
  assert.equal(store.read.get(`SELECT 1 FROM sqlite_master WHERE name = 'notes_more'`), undefined);
  assert.equal(checksum(one) === checksum(`${one} `), false);
});

test('a module’s step may make only its own names, and may not touch a table of the kernel', () => {
  const bad: [string, RegExp][] = [
    ['CREATE TABLE things (t TEXT) STRICT', /makes or changes "things". Its names must start with "notes_"/],
    ['CREATE INDEX IF NOT EXISTS other_idx ON notes_text (t)', /makes or changes "other_idx"/],
    ['DROP TABLE IF EXISTS demo_things', /makes or changes "demo_things"/],
    ['ALTER TABLE demo_things ADD COLUMN x TEXT', /makes or changes "demo_things"/],
    ['DROP TRIGGER events_in_order', /names a table of the kernel/],
    ['DROP TRIGGER events_no_delete', /names a table of the kernel/],
    ['CREATE TABLE notes_x (t TEXT) STRICT; DELETE FROM commands', /names a table of the kernel/],
    [
      'CREATE TRIGGER notes_t AFTER INSERT ON notes_text BEGIN DELETE FROM events; END',
      /names a table of the kernel/,
    ],
  ];
  for (const [sql, why] of bad) {
    const store = tempStore();
    assert.throws(() => migrate(store, stepsFor([{ id: 'notes', migrations: [sql] }])), why, sql);
    assert.equal(count(store.read, 'migrations'), 4, 'only the kernel’s steps are there');
  }
});

test('D5: a change and its audit line are stored together, or not at all', () => {
  const store = tempStore('MOCK', [
    { id: 'notes', migrations: ['CREATE TABLE notes_text (t TEXT NOT NULL) STRICT'] },
  ]);
  // The change throws after its audit line.
  assert.throws(
    () =>
      store.tx((tx) => {
        append(tx, line(1));
        tx.run('INSERT INTO notes_text (t) VALUES (?)', 'kept?');
        throw new Error('after the line');
      }),
    /after the line/,
  );
  // The audit line fails after the change.
  assert.throws(() =>
    store.tx((tx) => {
      tx.run('INSERT INTO notes_text (t) VALUES (?)', 'kept?');
      append(tx, { ...line(1), action: null as unknown as string });
    }),
  );
  assert.equal(count(store.read, 'notes_text'), 0);
  assert.equal(count(store.read, 'events'), 0);

  // The good case: both are there, and the numbers have no gap after the two failures.
  store.tx((tx) => {
    tx.run('INSERT INTO notes_text (t) VALUES (?)', 'kept');
    append(tx, line(1));
  });
  store.tx((tx) => append(tx, line(2)));
  assert.equal(count(store.read, 'notes_text'), 1);
  assert.deepEqual(
    store.read.all<{ seq: number }>('SELECT seq FROM events ORDER BY seq').map((r) => r.seq),
    [1, 2],
  );
  assert.deepEqual(eventProblems(store.read), []);
});

test('a transaction cannot wait, cannot nest, and its handle is dead when it ends', async () => {
  const store = tempStore();
  // An async function would hold the transaction across a wait: refused, and nothing is stored.
  assert.throws(() => store.tx(async (tx) => append(tx, line(1))), /must not be async/);
  assert.equal(count(store.read, 'events'), 0);
  assert.throws(() => store.tx(() => store.tx(() => 1)), /already open/);
  let kept: Parameters<Parameters<typeof store.tx>[0]>[0] | undefined;
  store.tx((tx) => {
    kept = tx;
  });
  assert.throws(() => kept!.run('DELETE FROM store'), /has ended/);
  assert.throws(() => kept!.all('SELECT 1'), /has ended/);
  await Promise.resolve();
});

test('D6: the audit lines are append-only, also for the server’s own connection', () => {
  const store = tempStore();
  store.tx((tx) => append(tx, line(1)));
  const tries = [
    `UPDATE events SET actor = 'Someone else'`,
    `UPDATE events SET seq = 9 WHERE seq = 1`,
    `DELETE FROM events`,
    `DELETE FROM events WHERE seq = 1`,
    `INSERT OR REPLACE INTO events (seq, at, actor, role, action, target, detail) VALUES (1, 'x', 'x', 'x', 'x', 'x', '{}')`,
  ];
  const more = [
    // A line with a number that is not the next one: no gap, and no line before another.
    `INSERT INTO events (seq, at, actor, role, action, target, detail) VALUES (5, 'x', 'x', 'x', 'x', 'x', '{}')`,
    `INSERT INTO events (seq, at, actor, role, action, target, detail) VALUES (0, 'x', 'x', 'x', 'x', 'x', '{}')`,
    `REPLACE INTO events (seq, at, actor, role, action, target, detail) VALUES (1, 'x', 'x', 'x', 'x', 'x', '{}')`,
    `INSERT INTO events (seq, at, actor, role, action, target, detail) VALUES (1, 'x', 'x', 'x', 'x', 'x', '{}')
       ON CONFLICT (seq) DO UPDATE SET actor = 'Someone else'`,
  ];
  for (const sql of [...tries, ...more])
    assert.throws(() => store.tx((tx) => tx.run(sql)), /append-only/, sql);
  assert.deepEqual(
    store.read.all('SELECT seq, actor FROM events').map((row) => ({ ...row })),
    [{ seq: 1, actor: 'Test' }],
  );
  // The read door cannot write at all.
  assert.throws(() => store.read.all(`DELETE FROM events`), /readonly/i);
  assert.throws(() => store.read.all(`INSERT INTO store (key, value) VALUES ('x', 'y')`), /readonly/i);
});

test('the hash chain: an edit in the middle of the audit lines is found', () => {
  const store = tempStore();
  for (const n of [1, 2, 3]) store.tx((tx) => append(tx, line(n)));
  assert.deepEqual(eventProblems(store.read), []);
  // Someone with the file takes the trigger away, edits line 2, and puts the trigger back.
  store.tx((tx) => {
    tx.run('DROP TRIGGER events_no_update');
    tx.run(`UPDATE events SET actor = 'Someone else' WHERE seq = 2`);
  });
  store.tx((tx) =>
    tx.run(
      `CREATE TRIGGER events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END`,
    ),
  );
  assert.deepEqual(eventProblems(store.read), [
    'The audit line 2 was changed, or a line before it was taken out.',
  ]);
});

test('the hash chain: a hashed line cannot pass as a line from before the hashes (#241)', () => {
  const store = tempStore();
  store.tx((tx) => append(tx, line(1)));
  assert.deepEqual(eventProblems(store.read), []);
  // The only hashed line is changed and its hash taken away, as if it came before the hashes.
  store.tx((tx) => {
    tx.run('DROP TRIGGER events_no_update');
    tx.run(`UPDATE events SET actor = 'Someone else', hash = NULL WHERE seq = 1`);
  });
  store.tx((tx) =>
    tx.run(
      `CREATE TRIGGER events_no_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'events are append-only'); END`,
    ),
  );
  assert.deepEqual(eventProblems(store.read), [
    'The audit line 1 was changed, or a line before it was taken out.',
  ]);
});

test('a database made with three kernel steps opens, and its hashed lines must keep their hash (#241)', () => {
  const store = openStore({ dir: join(tempFolder(), 'data'), mode: 'MOCK' });
  migrate(store, [{ module: 'kernel', steps: [EVENTS_SQL, COMMANDS_SQL, EVENTS_HASH_SQL] }]);
  for (const n of [1, 2]) store.tx((tx) => append(tx, line(n)));
  assert.equal(migrate(store, stepsFor([])), 1, 'only the new fourth step');
  assert.deepEqual(eventProblems(store.read), []);
  store.tx((tx) => {
    tx.run('DROP TRIGGER events_no_update');
    tx.run('UPDATE events SET hash = NULL');
  });
  assert.equal(
    eventProblems(store.read).at(-1),
    'The audit line 1 was changed, or a line before it was taken out.',
  );
  store.close();
});

test('A6: a MOCK server does not open a LIVE file, and the reverse', () => {
  const dir = join(tempFolder(), 'data');
  openStore({ dir, mode: 'MOCK' }).close();
  openStore({ dir, mode: 'LIVE' }).close();
  const [mock, live] = [storeFile(dir, 'MOCK'), storeFile(dir, 'LIVE')];
  renameSync(mock, `${mock}.aside`);
  renameSync(live, mock);
  renameSync(`${mock}.aside`, live);
  for (const f of readdirSync(dir).filter((f) => /-(wal|shm)$/.test(f)))
    renameSync(join(dir, f), join(dir, `${f}.old`));
  assert.throws(
    () => openStore({ dir, mode: 'MOCK' }),
    /is a LIVE database\. A MOCK server does not open it/,
  );
  assert.throws(
    () => openStore({ dir, mode: 'LIVE' }),
    /is a MOCK database\. A LIVE server does not open it/,
  );
  // The refusal leaves the lock free: the right file opens again.
  renameSync(mock, `${mock}.aside`);
  renameSync(live, mock);
  renameSync(`${mock}.aside`, live);
  openStore({ dir, mode: 'MOCK' }).close();
});

test('D3 (one process): a second writer of the same file is refused, and the first keeps working', () => {
  const dir = join(tempFolder(), 'data');
  const first = openStore({ dir, mode: 'MOCK' });
  migrate(first, stepsFor([]));
  assert.throws(() => openStore({ dir, mode: 'MOCK' }), /Another console server is the writer/);
  first.tx((tx) => append(tx, line(1)));
  assert.equal(count(first.read, 'events'), 1);
  // The other mode has its own file and its own lock.
  openStore({ dir, mode: 'LIVE' }).close();
  first.close();
  openStore({ dir, mode: 'MOCK' }).close();
});

test('D11: the folder is outside the checkout and private; the mode is tightened and checked', () => {
  // Inside the checkout: refused, also through a symbolic link, and nothing is made there.
  const inside = join(ROOT, 'console', 'data-test-refused');
  const link = join(tempFolder(), 'link');
  symlinkSync(join(ROOT, 'console'), link);
  try {
    for (const dir of [inside, join(link, 'data-test-refused')]) {
      let opened: { close(): void } | undefined;
      assert.throws(() => (opened = openStore({ dir, mode: 'MOCK' })), /cannot be inside the checkout/);
      opened?.close();
      assert.equal(existsSync(inside), false);
    }
    assert.throws(() => privateFolder(ROOT), /cannot be inside the checkout/);
  } finally {
    // If the refusal ever fails, the test does not leave a database in the checkout for the next run.
    rmSync(inside, { recursive: true, force: true });
  }

  // A folder that others can read: tightened, then checked.
  const open = join(tempFolder(), 'open');
  mkdirSync(open, { mode: 0o755 });
  chmodSync(open, 0o755);
  const store = openStore({ dir: open, mode: 'MOCK' });
  migrate(store, stepsFor([]));
  store.tx((tx) => append(tx, line(1)));
  assert.equal(statSync(open).mode & 0o777, 0o700);
  const files = readdirSync(open);
  assert.ok(files.includes('console-mock.sqlite') && files.includes('console-mock.lock'), files.join());
  for (const file of files) assert.equal(statSync(join(open, file)).mode & 0o777, 0o600, file);
  assert.deepEqual(openFiles(open, 'MOCK'), []);
  // A file that someone opened up is tightened at the next start.
  store.close();
  chmodSync(storeFile(open, 'MOCK'), 0o644);
  openStore({ dir: open, mode: 'MOCK' }).close();
  assert.equal(statSync(storeFile(open, 'MOCK')).mode & 0o777, 0o600);
});

test('D3 and D11: a file of the store is a plain file with one name: no symbolic link, no hard link', () => {
  const folder = (): string => {
    const dir = join(tempFolder(), 'data');
    mkdirSync(dir, { mode: 0o700 });
    return dir;
  };
  // The database file as a link that leads into the checkout: refused, and nothing is made there.
  const inside = join(ROOT, 'console', 'data-test-refused.sqlite');
  try {
    const dir = folder();
    symlinkSync(inside, join(dir, 'console-mock.sqlite'));
    assert.throws(() => openStore({ dir, mode: 'MOCK' }), /is a symbolic link/);
    assert.equal(existsSync(inside), false);
    assert.deepEqual(readdirSync(dir), ['console-mock.sqlite'], 'not even a lock file was made');
  } finally {
    for (const end of ['', '-wal', '-shm', '-journal']) rmSync(inside + end, { force: true });
  }

  // Two folders, one database: each folder would hold its own lock, and two writers would run.
  const real = folder();
  const first = openStore({ dir: real, mode: 'MOCK' });
  migrate(first, stepsFor([]));
  const linked = folder();
  symlinkSync(first.path, join(linked, 'console-mock.sqlite'));
  assert.throws(() => openStore({ dir: linked, mode: 'MOCK' }), /is a symbolic link/);
  const named = folder();
  linkSync(first.path, join(named, 'console-mock.sqlite'));
  assert.throws(() => openStore({ dir: named, mode: 'MOCK' }), /has a second name/);
  // The first server goes on. After a stop, its own file is refused too, until the second name is removed.
  first.tx((tx) => append(tx, line(1)));
  first.close();
  assert.throws(() => openStore({ dir: real, mode: 'MOCK' }), /has a second name/);
  rmSync(join(named, 'console-mock.sqlite'));
  openStore({ dir: real, mode: 'MOCK' }).close();

  // The lock file and SQLite's sidecar files are held to the same rule.
  for (const name of [
    'console-mock.lock',
    'console-mock.sqlite-wal',
    'console-mock.sqlite-shm',
    'console-mock.lock-journal',
  ]) {
    const dir = folder();
    symlinkSync(join(tempFolder(), 'elsewhere'), join(dir, name));
    assert.throws(() => openStore({ dir, mode: 'MOCK' }), /is a symbolic link/, name);
    assert.deepEqual(readdirSync(dir), [name], `${name}: nothing else was made`);
  }
  // Something that is not a file.
  const dir = folder();
  mkdirSync(join(dir, 'console-mock.sqlite'));
  assert.throws(() => openStore({ dir, mode: 'MOCK' }), /is not a plain file/);
});

test('D11: a relative folder that does not exist yet keeps its whole name', () => {
  const home = process.cwd();
  const outside = tempFolder();
  try {
    process.chdir(outside);
    assert.equal(realPath('new-relative-cache'), join(outside, 'new-relative-cache'));
    assert.equal(realPath('a/b/c'), join(outside, 'a', 'b', 'c'));
    assert.equal(realPath('./x/../new-relative-cache'), join(outside, 'new-relative-cache'));
    assert.equal(privateFolder('new-relative-cache'), join(outside, 'new-relative-cache'));
    assert.deepEqual(readdirSync(outside), ['new-relative-cache']);
    const store = openStore({ dir: 'new-relative-cache/data', mode: 'MOCK' });
    assert.equal(store.path, join(outside, 'new-relative-cache', 'data', 'console-mock.sqlite'));
    store.close();
    // A link that leads nowhere is not a missing folder.
    symlinkSync(join(outside, 'nowhere'), join(outside, 'dangling'));
    assert.throws(() => privateFolder('dangling/data'), /leads nowhere/);
  } finally {
    process.chdir(home);
  }
});

test('D10: a backup that runs while a writer adds lines is one snapshot with no gap', async () => {
  const wanted = stepsFor([]);
  const store = tempStore();
  let written = 0;
  const write = (lines: number): void => {
    for (let i = 0; i < lines; i += 1) store.tx((tx) => append(tx, line((written += 1))));
  };
  write(500);
  const before = written; // W: the highest number committed before the backup began
  let running = true;
  const writer = (async () => {
    while (running) {
      write(5);
      await new Promise((r) => setImmediate(r));
    }
  })();
  const out = join(tempFolder(), 'backups', 'console.backup');
  await backupFile(store.path, out);
  running = false;
  await writer;
  assert.ok(written > before, 'the writer went on while the backup ran');

  assert.equal(statSync(out).mode & 0o777, 0o600);
  const restored = join(tempFolder(), 'restored', 'console-mock.sqlite');
  assert.deepEqual(restoreFile(out, restored, wanted), []);
  const copy = openReadOnly(restored);
  const { lines, first, last } = copy.get<{ lines: number; first: number; last: number }>(
    'SELECT COUNT(*) AS lines, MIN(seq) AS first, MAX(seq) AS last FROM events',
  )!;
  copy.close();
  assert.deepEqual([first, last], [1, lines], 'lines 1 to K, no gap');
  assert.ok(lines >= before, `K (${lines}) is W (${before}) or more`);
  assert.ok(lines <= written);

  // A backup or a restore never writes over a file.
  await assert.rejects(backupFile(store.path, out), /exists already/);
  assert.throws(() => restoreFile(out, restored, wanted), /exists already/);
  // A symbolic link that leads nowhere is in the way too: the file would be made where the link points.
  const inside = join(ROOT, 'console', 'backup-test-refused');
  const link = join(tempFolder(), 'link.backup');
  symlinkSync(inside, link);
  try {
    await assert.rejects(backupFile(store.path, link), /exists already/);
    assert.throws(() => restoreFile(out, link, wanted), /exists already/);
    assert.equal(existsSync(inside), false);
  } finally {
    rmSync(inside, { force: true });
  }
  // The restored file starts as a server's database.
  const again = openStore({ dir: join(restored, '..'), mode: 'MOCK' });
  assert.equal(migrate(again, wanted), 0);
  again.close();
});

test('check finds a gap, a missing trigger, a changed step and a file that is not a database', () => {
  const wanted = stepsFor([]);
  const store = tempStore();
  for (const n of [1, 2, 3]) store.tx((tx) => append(tx, line(n)));
  assert.deepEqual(checkFile(store.path, wanted), []);
  assert.match(
    checkFile(store.path, stepsFor([{ id: 'notes', migrations: ['CREATE TABLE notes_t (t TEXT)'] }])).join(),
    /lacks step 1 of the module "notes"/,
  );

  // What M1 does not stop: a program with the file removes a trigger and a line. The check then says so.
  store.tx((tx) => {
    tx.exec('DROP TRIGGER events_no_delete');
    tx.run('DELETE FROM events WHERE seq = 2');
    tx.run(`UPDATE migrations SET checksum = 'x' WHERE module = 'kernel' AND step = 2`);
  });
  const problems = checkFile(store.path, wanted).join('\n');
  assert.match(problems, /have a gap: 2 lines, numbered 1 to 3/);
  assert.match(problems, /trigger events_no_delete is missing/);
  assert.match(problems, /step 2 of the module "kernel" was changed/);
  assert.match(checkFile(join(tempFolder(), 'nothing.sqlite'), wanted).join(), /There is no file/);
  assert.match(
    checkFile(join(ROOT, 'console', 'package.json'), wanted).join(),
    /cannot be read as a console database/,
  );
});
