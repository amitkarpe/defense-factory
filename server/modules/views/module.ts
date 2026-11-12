// Saved views: a named set of filters, sort and columns. A view's state is the same text as the grid's URL query.
import { randomUUID } from 'node:crypto';
import { Refusal } from '../../kernel/db.ts';
import { need } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';

const SCHEMA = `CREATE TABLE views (id TEXT PRIMARY KEY, resource TEXT NOT NULL, name TEXT NOT NULL, owner TEXT, builtin INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 100, state TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
INSERT INTO views VALUES
  ('all-open', 'findings', 'All open', NULL, 1, 1, 'status=open,requested&sort=due&order=asc', '2026-11-13T00:00:00.000Z'),
  ('critical-high', 'findings', 'Critical and high, open', NULL, 1, 2, 'status=open,requested&severity=critical,high&sort=severity&order=asc', '2026-11-13T00:00:00.000Z'),
  ('overdue', 'findings', 'Overdue', NULL, 1, 3, 'due=overdue&sort=due&order=asc', '2026-11-13T00:00:00.000Z'),
  ('waiting', 'findings', 'Waiting for approval', NULL, 1, 4, 'status=requested&sort=due&order=asc', '2026-11-13T00:00:00.000Z');`;

export default {
  id: 'views',
  migrations: [SCHEMA],
  routes(api) {
    api.get('/views', c => {
      const data = c.var.db.prepare("SELECT id, name, owner, builtin, state FROM views WHERE resource = 'findings' AND (builtin = 1 OR owner = ?) ORDER BY builtin DESC, position, created_at").all(c.var.actor.name);
      return c.json({ data, total: data.length });
    });
    api.post('/views', need('views.save'), async c => {
      const body = await c.req.json().catch(() => ({}));
      const name = typeof body.name === 'string' ? body.name.trim() : '', state = typeof body.state === 'string' ? body.state : '';
      if (name.length < 1 || name.length > 40) throw new Refusal(400, 'Give the view a name (1 to 40 characters).');
      if (state.length > 1000) throw new Refusal(400, 'This view is too large to save.');
      const id = randomUUID();
      c.var.db.prepare('INSERT INTO views (id, resource, name, owner, state, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, 'findings', name, c.var.actor.name, state, new Date().toISOString());
      return c.json({ id, name, owner: c.var.actor.name, builtin: 0, state }, 201);
    });
    api.delete('/views/:id', need('views.save'), c => {
      const done = c.var.db.prepare('DELETE FROM views WHERE id = ? AND builtin = 0 AND owner = ?').run(c.req.param('id'), c.var.actor.name);
      if (Number(done.changes) !== 1) throw new Refusal(404, 'You can delete only your own views.');
      return c.json({ ok: true });
    });
  },
} satisfies ServerModule;
