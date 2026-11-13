// The People module (docs/foundation/M2.md, slice 2): who may act, by name and role, as the old page reads it.
// LIVE reads the owner's people file on this Mac, read-only, with the old page's own reader (app/src/core).
// MOCK shows the sample people. A row that the reader leaves out shows, with what was wrong. No e-mail is shown.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { PersonRow } from '../../../contract/people.ts';
import { readPeople, ROLE_LABEL, type Person } from '../../../../app/src/core/people.ts';
import { namedActions, SAMPLE_PEOPLE } from '../../kernel/auth.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import type { ServerModule } from '../../kernel/module.ts';

export const PEOPLE_ACTIONS = namedActions({ read: ['people.read'], write: [] });
/** As the bridge: a larger file is not read. */
const MAX_BYTES = 64 * 1024;

/** The owner's people file: the same path as the bridge's. */
export const peopleFile = (env: Record<string, string | undefined>): string =>
  env.DF_PEOPLE_FILE ?? join(homedir(), '.config/defense-factory/people.json');

/** The file as the bridge reads it: no file is no list; a file that is too large or not JSON is one problem. */
export function readFile(path: string): { people: Person[]; problems: string[] } {
  // One open file, and at most one byte more than the limit is read: a file that grows after the open is not
  // read whole (#239 review).
  let text: string;
  let fd: number | undefined;
  try {
    fd = openSync(path, 'r');
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let size = 0;
    for (let n = 1; n > 0 && size < buffer.length; size += n)
      n = readSync(fd, buffer, size, buffer.length - size, null);
    if (size > MAX_BYTES)
      return { people: [], problems: ['The people list is larger than 64 KB. It was not read.'] };
    text = buffer.toString('utf8', 0, size);
  } catch {
    return { people: [], problems: [] };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  try {
    return readPeople(JSON.parse(text));
  } catch {
    return { people: [], problems: ['The people list is not valid JSON.'] };
  }
}

export function personRows(list: { people: Person[]; problems: string[] }): PersonRow[] {
  return [
    ...list.people.map((p, order) => ({
      id: `person-${p.name}`,
      order,
      name: p.name,
      role: ROLE_LABEL[p.role],
      kind: 'person' as const,
      problem: '',
    })),
    ...list.problems.map((problem, n) => ({
      id: `problem-${n}`,
      order: list.people.length + n,
      name: 'A row was left out',
      role: 'Left out',
      kind: 'problem' as const,
      problem,
    })),
  ];
}

/** `env`: where the people file is, read in LIVE only. */
export function peopleModule(env: Record<string, string | undefined> = process.env): ServerModule {
  return {
    id: 'people',
    actions: PEOPLE_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const path = peopleFile(env);
      // The bridge reads the file again for every request: a change needs no restart. The revision follows it.
      const rev = (): string => {
        if (!live) return 'sample';
        try {
          const s = statSync(path);
          return `${s.ino}.${s.size}.${s.mtimeMs}.${s.ctimeMs}`;
        } catch {
          return 'none';
        }
      };
      const sample = { people: SAMPLE_PEOPLE as Person[], problems: [] };
      const list: ListDef<PersonRow> = {
        rev,
        rows: () => personRows(live ? readFile(path) : sample),
        id: (row) => row.id,
        sorts: { order: (row) => row.order, name: (row) => row.name, role: (row) => row.role },
        defaultSort: { sort: 'order', order: 'asc' },
        filters: { role: (row) => row.role },
        search: (rows, q) => rows.filter((row) => row.name.toLowerCase().includes(q.toLowerCase())),
      };
      listRoutes(kit, '/v1/people/items', 'people.read', list);
    },
  };
}
