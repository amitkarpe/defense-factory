// The People module (docs/foundation/M2.md, slice 2). The old side is the bridge's own `loadPeople`, on the same
// file: no file, a good file, rows that are left out, files that are too large (also by one byte), and one that is not JSON.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { PersonRow } from '../../../contract/people.ts';
import { ROLE_LABEL, type Person } from '../../../../app/src/core/people.ts';
import type { Page } from '../../kernel/list.ts';
import { fakeBridge, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { peopleModule } from './index.ts';

// The bridge reads the path of the file once, when it is loaded. So the path is set first.
const FILE = join(tempFolder(), 'people.json');
process.env.DF_PEOPLE_FILE = FILE;
const bridge = (await import(new URL('../../../../bridge/people.ts', import.meta.url).href)) as {
  PEOPLE_FILE: string;
  loadPeople(): Promise<{ file: boolean; people: Person[]; problems: string[] }>;
};
assert.equal(bridge.PEOPLE_FILE, FILE);

let calls = 0;
const ask = fakeBridge(() => {
  calls += 1;
  return Promise.reject(new Error('no bridge in this test'));
}).ask;
const live = () => server('LIVE', ask, undefined, [peopleModule({ DF_PEOPLE_FILE: FILE })]);
async function rows(s: ReturnType<typeof live>, query = ''): Promise<PersonRow[]> {
  const r = await s.call(`/v1/people/items${query}`);
  assert.equal(r.status, 200);
  return ((await r.json()) as Page<PersonRow>).data;
}

const GOOD = {
  people: [
    { name: 'Asha Rao', role: 'ops', email: 'asha@example.com' },
    { name: 'Mei Lin', role: 'Manager' },
    { name: 'x', role: 'ops' },
    { name: 'Asha Rao', role: 'manager' },
    { name: 'Dev Kumar', role: 'admin' },
  ],
};
/** A people file of exactly `size` bytes. */
const padded = (size: number): string => {
  const empty = JSON.stringify({ people: GOOD.people, pad: '' });
  return JSON.stringify({ people: GOOD.people, pad: 'x'.repeat(size - empty.length) });
};
const FILES: Record<string, string | null> = {
  missing: null,
  good: JSON.stringify(GOOD),
  'too large': JSON.stringify({ people: [], pad: 'x'.repeat(70 * 1024) }),
  // At the limit, and one byte over it.
  'exactly 64 KB': padded(64 * 1024),
  'one byte over 64 KB': padded(64 * 1024 + 1),
  'not JSON': '{ people: ',
  'not a list': '{"people": 3}',
};

test("the new list equals the bridge's people list, on seven files; no e-mail is shown", async () => {
  for (const [name, text] of Object.entries(FILES)) {
    if (text === null) rmSync(FILE, { force: true });
    else writeFileSync(FILE, text);
    const old = await bridge.loadPeople();
    const got = await rows(live());
    const people = got.filter((r) => r.kind === 'person');
    assert.deepEqual(
      people.map((r) => [r.name, r.role]),
      old.people.map((p) => [p.name, ROLE_LABEL[p.role]]),
      name,
    );
    assert.deepEqual(
      got.filter((r) => r.kind === 'problem').map((r) => r.problem),
      old.problems,
      name,
    );
    assert.equal(JSON.stringify(got).includes('@'), false, `${name}: no e-mail`);
  }
  writeFileSync(FILE, JSON.stringify(GOOD));
  assert.deepEqual(
    (await rows(live(), '?role=Manager')).map((r) => r.name),
    ['Mei Lin'],
  );
  assert.deepEqual(
    (await rows(live(), '?q=asha')).map((r) => r.name),
    ['Asha Rao'],
  );
  assert.equal(calls, 0, 'a reader asks no bridge');
});

test('the list follows the file without a restart; MOCK shows the sample people and reads no file', async () => {
  writeFileSync(FILE, JSON.stringify({ people: [{ name: 'Ben Tan', role: 'ops' }] }));
  const s = live();
  assert.deepEqual(
    (await rows(s)).map((r) => r.name),
    ['Ben Tan'],
  );
  writeFileSync(
    FILE,
    JSON.stringify({
      people: [
        { name: 'Ben Tan', role: 'ops' },
        { name: 'Mei Lin', role: 'manager' },
      ],
    }),
  );
  assert.deepEqual(
    (await rows(s)).map((r) => r.name),
    ['Ben Tan', 'Mei Lin'],
  );
  const mock = server('MOCK', undefined, undefined, [peopleModule({ DF_PEOPLE_FILE: FILE })]);
  assert.deepEqual(
    (await rows(mock)).map((r) => r.name),
    ['Ben Tan', 'Asha Rao', 'Mei Lin', 'Dev Kumar'],
  );
});
