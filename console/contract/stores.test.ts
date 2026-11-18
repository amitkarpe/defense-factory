// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: each store has one writer.
// One writer for each store, and the console's ports (docs/foundation/M1.md, section 1).
// These tests read the source. They hold from the first console file on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeFiles, consoleSource, read, readJson } from './source.ts';

interface Store {
  id: string;
  file: string;
  env: string;
  writer: string;
  console: 'none' | 'read' | 'write';
}
interface LabRow {
  page: number;
  bridge: number;
  console: number;
  consoleServer: number;
}

const stores = readJson<{ stores: Store[] }>('console/contract/stores.json').stores;
const labs = readJson<{ labs: Record<string, LabRow> }>('lab/labs.json').labs;

/** The one folder of the console that may read the old log. */
const AUDIT = 'console/server/modules/audit/';
/** The one folder of the console that may read the people file. */
const PEOPLE = 'console/server/modules/people/';
/** The one file of the console that may open SQLite (rule 3 of section 2). */
const DB = 'console/server/kernel/db.ts';

test('each store has one known writer, and the console writes only its own', () => {
  for (const s of stores) {
    assert.ok(
      ['bridge', 'owner', 'estate', 'console'].includes(s.writer),
      `${s.id}: unknown writer "${s.writer}"`,
    );
    assert.equal(
      s.console === 'write',
      s.writer === 'console',
      `${s.id}: only the console's own store may be written by it`,
    );
  }
  for (const field of ['id', 'file', 'env'] as const) {
    assert.equal(new Set(stores.map((s) => s[field])).size, stores.length, `two stores share one ${field}`);
  }
});

test("the console's source never names a store that it must not open", () => {
  for (const f of consoleSource()) {
    const text = read(f);
    for (const s of stores.filter((s) => s.console === 'none')) {
      assert.ok(
        !text.includes(s.file) && !text.includes(s.env),
        `${f} names ${s.file} (${s.env}): the writer is ${s.writer}`,
      );
    }
  }
});

test('only the Audit module names the old log', () => {
  const log = stores.find((s) => s.id === 'ledger');
  assert.ok(log);
  for (const f of consoleSource()) {
    const text = read(f);
    if (!f.startsWith(AUDIT))
      assert.ok(
        !text.includes(log.file) && !text.includes(log.env),
        `${f} names the old log outside ${AUDIT}`,
      );
  }
});

test('only the People module names the people file, and it only reads it', () => {
  const people = stores.find((s) => s.id === 'people');
  assert.ok(people && people.console === 'read');
  for (const f of consoleSource()) {
    const text = read(f);
    if (!f.startsWith(PEOPLE) && f !== 'console/README.md')
      assert.ok(!text.includes(people.file) && !text.includes(people.env), `${f} names the people file`);
    if (f.startsWith(PEOPLE))
      assert.ok(!/write|append|rename|unlink|mkdir/i.test(text.replace(/write: \[\]/, '')), `${f} writes`);
  }
});

test('the bridge is the only writer of the old log', () => {
  const writers = [...codeFiles('bridge'), ...codeFiles('server'), ...codeFiles('console')].filter((f) =>
    /\b(appendFile|writeFile)(Sync)?\(\s*LEDGER_FILE\b/.test(read(f)),
  );
  assert.deepEqual(writers, ['bridge/ledger.ts']);
});

test('only kernel/db.ts opens SQLite in the console', () => {
  for (const f of consoleSource()) {
    if (f !== DB) assert.ok(!read(f).includes('node:sqlite'), `${f} names node:sqlite; only ${DB} may`);
  }
});

test('each lab row has the two console ports, and no port is used twice', () => {
  const all: number[] = [];
  for (const [name, row] of Object.entries(labs)) {
    assert.equal(row.console, row.page + 7, `${name}: the console page is the page port + 7`);
    assert.equal(row.consoleServer, row.page + 8, `${name}: the console server is the page port + 8`);
    // bridge + 1 is the spare port of the old lab (app/src/core/labname.ts).
    all.push(row.page, row.bridge, row.bridge + 1, row.console, row.consoleServer);
  }
  assert.equal(new Set(all).size, all.length, 'two labs, or two parts of one lab, share a port');
});
