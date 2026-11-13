// A second test module: one list of 12,000 generated lines in a table of this database, with an export of a
// selection and one command that changes a line. The grid tests and the list tests use it.
// It is not in modules/index.ts, and no real server has it.
import { Refusal, type Policy } from '../kernel/auth.ts';
import type { Reader } from '../kernel/db.ts';
import { listRoutes, selected, tableRev, type ListDef } from '../kernel/list.ts';
import type { ChangeCommand, ServerModule } from '../kernel/module.ts';

export const LINES = 12_000;
export const KINDS = ['scan', 'patch', 'approve', 'export'] as const;
export const LINES_FORMAT = 'defense-factory-lines-mock';

export const LINES_ACTIONS: Policy = {
  'lines.read': ['reader', 'ops', 'manager'],
  // A read with a body: it changes nothing. Open to the reader, as the old page's export is.
  'lines.export': ['reader', 'ops', 'manager'],
  'lines.edit': ['ops', 'manager'],
};

// Made in SQL, so every database has the same lines. Every fifth line has the time of the line before it:
// a sort by time has ties, and the tie-break must decide them.
const LINES_STEPS = [
  `CREATE TABLE lines_entries (
     id TEXT PRIMARY KEY, at TEXT NOT NULL, kind TEXT NOT NULL, who TEXT NOT NULL, place TEXT NOT NULL,
     text TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1
   ) STRICT;
   WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${LINES})
   INSERT INTO lines_entries (id, at, kind, who, place, text)
   SELECT
     printf('line-%05d', i),
     strftime('%Y-%m-%dT%H:%M:%SZ', 1760000000 + (i - (i % 5 = 0)) * 420, 'unixepoch'),
     CASE WHEN i % 10 < 4 THEN 'scan' WHEN i % 10 < 7 THEN 'patch' WHEN i % 10 < 9 THEN 'approve' ELSE 'export' END,
     CASE (i * 7) % 5 WHEN 0 THEN 'Ben Tan' WHEN 1 THEN 'Asha Rao' WHEN 2 THEN 'Mei Lin' WHEN 3 THEN 'Dev Kumar'
       ELSE 'Console server' END,
     printf('srv-%02d', i % 40),
     printf('Sample line %d of the mock list', i)
   FROM n;`,
];

export interface Line {
  id: string;
  at: string;
  kind: string;
  who: string;
  place: string;
  text: string;
  rev: number;
}

export const linesList: ListDef<Line> = {
  rev: tableRev,
  // rowid is the order in which the lines were written: the place that decides a tie.
  rows: (read) => read.all<Line>('SELECT * FROM lines_entries ORDER BY rowid').map((row) => ({ ...row })),
  id: (line) => line.id,
  sorts: { at: (l) => l.at, kind: (l) => l.kind, who: (l) => l.who, place: (l) => l.place },
  defaultSort: { sort: 'at', order: 'desc' },
  filters: { kind: (l) => l.kind, who: (l) => l.who },
  search: (rows, q) => {
    const wanted = q.toLowerCase();
    return rows.filter((l) => `${l.id} ${l.place} ${l.text}`.toLowerCase().includes(wanted));
  },
};

interface Edit {
  id: string;
  kind: string;
}
const lineRev = (read: Reader, input: Edit): number =>
  read.get<{ rev: number }>('SELECT rev FROM lines_entries WHERE id = ?', input.id)?.rev ?? 0;

/** Gives a line another kind, so a test can make a line leave a filter or enter it. */
const edit: ChangeCommand<Edit> = {
  kind: 'change',
  action: 'lines.edit',
  modes: ['MOCK'],
  input: (raw) => {
    const { id, kind } = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !/^line-\d{5}$/.test(id)) throw new Refusal(400, 'Name the line.');
    if (!KINDS.includes(kind as (typeof KINDS)[number])) throw new Refusal(400, 'Give a kind.');
    return { id, kind: kind as string };
  },
  target: (input) => `line:${input.id}`,
  revision: lineRev,
  change: (tx, input) => {
    tx.run('UPDATE lines_entries SET kind = ?, rev = rev + 1 WHERE id = ?', input.kind, input.id);
    return { rev: lineRev(tx, input) };
  },
};

export const linesModule: ServerModule = {
  id: 'lines',
  actions: LINES_ACTIONS,
  migrations: LINES_STEPS,
  commands: [edit],
  routes: (kit) => {
    listRoutes(kit, '/v1/lines/entries', 'lines.read', linesList);
    // The same list on a source with no line at all: a grid must say "nothing here", not "nothing matches" (G12).
    listRoutes(kit, '/v1/lines/none', 'lines.read', { ...linesList, rows: () => [] });
    kit.query('/v1/lines/entries/export', 'lines.export', async (c) => {
      const { rows, rev } = await selected(c, linesList);
      return c.json({ format: LINES_FORMAT, rev, exportedAt: new Date().toISOString(), lines: rows });
    });
  },
};
