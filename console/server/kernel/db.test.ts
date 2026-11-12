// The runtime check (docs/foundation/M1.md, section 4.1). Run: node --test console/server/kernel/*.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIN_NODE, requireRuntime, runtimeProblems } from './db.ts';

/** A stand-in for node:sqlite with only the parts a case needs. */
function fakeSqlite(
  parts: { backup?: boolean; isTransaction?: boolean; strict?: boolean; opens?: boolean } = {},
) {
  const { backup = true, isTransaction = true, strict = true, opens = true } = parts;
  class DatabaseSync {
    isTransaction = isTransaction ? false : undefined;
    constructor() {
      if (!opens) throw new Error('cannot open');
    }
    exec(sql: string): void {
      if (!strict && sql.includes('STRICT')) throw new Error('near "STRICT": syntax error');
    }
    close(): void {}
  }
  return { DatabaseSync, ...(backup ? { backup: () => Promise.resolve(0) } : {}) } as never;
}

test('this runtime can start the console server', () => {
  assert.deepEqual(runtimeProblems(), []);
  assert.doesNotThrow(() => requireRuntime());
});

test('an old Node is named with its version', () => {
  assert.deepEqual(runtimeProblems('22.11.0', fakeSqlite()), [
    `Node ${MIN_NODE} or newer is needed; this is Node 22.11.0.`,
  ]);
  assert.deepEqual(runtimeProblems(`${MIN_NODE}.0.0`, fakeSqlite()), []);
  assert.equal(runtimeProblems('not-a-version', fakeSqlite()).length, 1);
});

test('each missing part of node:sqlite is named', () => {
  assert.deepEqual(runtimeProblems('26.0.0', null), ['This Node has no node:sqlite.']);
  assert.deepEqual(runtimeProblems('26.0.0', {}), [
    'node:sqlite has no backup().',
    'node:sqlite has no DatabaseSync.',
  ]);
  assert.deepEqual(runtimeProblems('26.0.0', fakeSqlite({ backup: false })), [
    'node:sqlite has no backup().',
  ]);
  assert.deepEqual(runtimeProblems('26.0.0', fakeSqlite({ isTransaction: false })), [
    'A database has no isTransaction.',
  ]);
  assert.deepEqual(runtimeProblems('26.0.0', fakeSqlite({ strict: false })), [
    'SQLite here has no STRICT tables.',
  ]);
  assert.deepEqual(runtimeProblems('26.0.0', fakeSqlite({ opens: false })), [
    'node:sqlite cannot open a database in memory.',
  ]);
});

test('the start stops with one line that names every problem', () => {
  const problems = runtimeProblems('20.1.0', fakeSqlite({ backup: false, strict: false }));
  assert.equal(problems.length, 3);
  assert.throws(
    () => requireRuntime(problems),
    (e: Error) => {
      assert.ok(e.message.startsWith('The console server cannot start. '));
      assert.ok(!e.message.includes('\n'));
      for (const p of problems) assert.ok(e.message.includes(p));
      return true;
    },
  );
});
