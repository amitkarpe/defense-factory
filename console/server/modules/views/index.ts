// Saved grid views. Personal, MOCK-only writes through the kernel's atomic/repeat-safe journal.
import type { SavedGridState, SavedView } from '../../../contract/views.ts';
import { namedActions, Refusal } from '../../kernel/auth.ts';
import type { Reader } from '../../kernel/db.ts';
import type { ChangeCommand, ServerModule } from '../../kernel/module.ts';

const SQL = `CREATE TABLE views_items (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, list TEXT NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE, state TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE (owner, list, name)
) STRICT;
CREATE INDEX views_owner ON views_items (owner, list, name);`;
type Stored = Omit<SavedView, 'state'> & { state: string };
const shown = (row: Stored): SavedView => ({ ...row, state: JSON.parse(row.state) as SavedGridState });
const bad = (): never => {
  throw new Refusal(400, 'Give a view name and valid filters, sort and columns.');
};
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return bad();
  return value as Record<string, unknown>;
};
const text = (value: unknown, max: number): string =>
  typeof value === 'string' && value.length <= max && !/[\u0000-\u001f]/.test(value) ? value : bad();
const field = (value: unknown): string => {
  const name = text(value, 60);
  return /^[a-z][a-z0-9_-]*$/.test(name) ? name : bad();
};
function listName(value: unknown): string {
  const list = text(value, 150);
  return /^\/v1\/[a-z0-9/-]+$/.test(list) ? list : bad();
}
function stateOf(raw: unknown): SavedGridState {
  const s = object(raw),
    filters = object(s.filters);
  if (
    Object.keys(filters).length > 20 ||
    !Array.isArray(s.columns) ||
    !s.columns.length ||
    s.columns.length > 50
  )
    return bad();
  const parsed: Record<string, string[]> = Object.create(null);
  for (const key of Object.keys(filters).sort()) {
    const values = filters[key];
    if (!Array.isArray(values) || values.length > 50) return bad();
    parsed[field(key)] = [...new Set(values.map((v) => text(v, 200)))].sort();
  }
  if (s.order !== 'asc' && s.order !== 'desc') return bad();
  return {
    q: text(s.q, 200),
    filters: parsed,
    sort: field(s.sort),
    order: s.order,
    columns: [...new Set(s.columns.map(field))],
  };
}
function saveInput(raw: unknown) {
  const input = object(raw),
    name = text(input.name, 60).trim();
  if (!name) return bad();
  return { list: listName(input.list), name, state: stateOf(input.state) };
}
const owned = (read: Reader, id: string, owner: string): Stored => {
  const row = read.get<Stored>('SELECT * FROM views_items WHERE id = ? AND owner = ?', id, owner);
  if (!row) throw new Refusal(404, 'This saved view is not yours, or it was deleted. Refresh the views.');
  return row;
};
const save: ChangeCommand<ReturnType<typeof saveInput>> = {
  kind: 'change',
  action: 'views.save',
  modes: ['MOCK'],
  input: saveInput,
  target: (input) => `view:${input.list}:${input.name}`,
  change(tx, input, actor) {
    if (
      tx.get(
        'SELECT id FROM views_items WHERE owner = ? AND list = ? AND name = ?',
        actor.name,
        input.list,
        input.name,
      )
    )
      throw new Refusal(409, 'A view with this name already exists. Choose another name.');
    const row = tx.get<Stored>(
      `INSERT INTO views_items (id, owner, list, name, state)
      VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?) RETURNING *`,
      actor.name,
      input.list,
      input.name,
      JSON.stringify(input.state),
    )!;
    return shown(row);
  },
};
const remove: ChangeCommand<{ id: string }> = {
  kind: 'change',
  action: 'views.delete',
  modes: ['MOCK'],
  input(raw) {
    const id = text(object(raw).id, 32);
    return /^[a-f0-9]{32}$/.test(id) ? { id } : bad();
  },
  target: ({ id }) => `view:${id}`,
  revision: (read, { id }) =>
    read.get<{ revision: number }>('SELECT revision FROM views_items WHERE id = ?', id)?.revision ?? 0,
  change(tx, { id }, actor) {
    owned(tx, id, actor.name);
    tx.run('DELETE FROM views_items WHERE id = ? AND owner = ?', id, actor.name);
    return { id, deleted: true };
  },
};
export const viewsModule: ServerModule = {
  id: 'views',
  migrations: [SQL],
  actions: namedActions({ read: ['views.read'], write: ['views.save', 'views.delete'] }),
  commands: [save, remove],
  routes(kit) {
    kit.get('/v1/views/items', 'views.read', (c) => {
      const list = listName(c.req.query('list'));
      const data = c.var.read
        .all<Stored>(
          'SELECT * FROM views_items WHERE owner = ? AND list = ? ORDER BY name, id',
          c.var.actor.name,
          list,
        )
        .map(shown);
      return c.json({ data, total: data.length });
    });
  },
};
