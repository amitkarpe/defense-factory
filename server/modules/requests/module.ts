// Change requests: an ops engineer asks, another person who is a manager approves. The agent and the page never change a finding directly.
import { Refusal, tx, type Db } from '../../kernel/db.ts';
import { need, type Actor } from '../../kernel/auth.ts';
import { record } from '../../kernel/audit.ts';
import { matching, type Query } from '../../kernel/query.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { mockData, seedRequests } from '../../../docs/foundation/proto-kit/mockdata.ts';
import { FINDINGS } from '../estate/module.ts';

export const MAX_ITEMS = 500;
type Item = { id: string; revision: number };
type Row = { id: string; state: string; requester: string; approver: string | null; reason: string; created_at: string; decided_at: string | null };

const SCHEMA = `
CREATE TABLE requests (
  id TEXT PRIMARY KEY, action TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('pending','done','rejected','stale')),
  requester TEXT NOT NULL, approver TEXT, reason TEXT NOT NULL, decision_reason TEXT, created_at TEXT NOT NULL, decided_at TEXT, result TEXT
) STRICT;
CREATE TABLE request_items (request_id TEXT NOT NULL REFERENCES requests(id), finding_id TEXT NOT NULL REFERENCES findings(id), revision INTEGER NOT NULL, PRIMARY KEY (request_id, finding_id)) STRICT;
CREATE INDEX request_items_finding ON request_items (finding_id);
`;

function nextId(db: Db) {
  const last = (db.prepare("SELECT max(CAST(substr(id, 5) AS INTEGER)) AS n FROM requests").get() as { n: number | null }).n ?? 0;
  return `REQ-${String(last + 1).padStart(4, '0')}`;
}

/** Freeze a list of open findings into one request. Everything in one transaction, with its audit lines. */
export function propose(db: Db, actor: Actor, input: { reason?: unknown; ids?: unknown; filter?: unknown; except?: unknown }, at = new Date().toISOString(), fixedId?: string) {
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length < 3 || reason.length > 500) throw new Refusal(400, 'Write a reason (3 to 500 characters).');
  let items: Item[];
  if (input.filter && typeof input.filter === 'object') {
    // "All that match": the server expands the filter. Only open findings can be requested.
    const except = new Set(Array.isArray(input.except) ? input.except.slice(0, MAX_ITEMS).map(String) : []);
    items = matching<Item>(db, FINDINGS, input.filter as Query, 'id, revision', MAX_ITEMS + except.size).filter(i => !except.has(i.id));
  } else if (Array.isArray(input.ids)) {
    items = input.ids.map(i => ({ id: String(i?.id), revision: Number(i?.revision) }));
  } else throw new Refusal(400, 'Select findings first.');
  if (items.length < 1) throw new Refusal(400, 'No open finding is selected.');
  if (items.length > MAX_ITEMS) throw new Refusal(400, `One request holds up to ${MAX_ITEMS} findings. Narrow the filter, or select fewer.`);
  if (new Set(items.map(i => i.id)).size !== items.length) throw new Refusal(400, 'A finding is selected twice.');
  return tx(db, () => {
    const read = db.prepare('SELECT status, revision FROM findings WHERE id = ?');
    for (const item of items) {
      const now = read.get(item.id) as { status: string; revision: number } | undefined;
      if (!now) throw new Refusal(400, `No such finding: ${item.id}`);
      if (now.status !== 'open') throw new Refusal(409, `${item.id} is not open any more. Refresh first.`);
      if (now.revision !== item.revision) throw new Refusal(409, 'Selection changed. Refresh first.');
    }
    const id = fixedId ?? nextId(db);
    db.prepare('INSERT INTO requests (id, action, state, requester, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, 'fix', 'pending', actor.name, reason, at);
    const add = db.prepare('INSERT INTO request_items VALUES (?, ?, ?)'), mark = db.prepare("UPDATE findings SET status = 'requested' WHERE id = ?");
    for (const item of items) {
      add.run(id, item.id, item.revision); mark.run(item.id);
      record(db, actor, { at, action: 'requested', kind: 'finding', id: item.id, request: id, detail: { reason } });
    }
    record(db, actor, { at, action: 'requested', kind: 'request', id, request: id, detail: { count: items.length, reason } });
    return { id, count: items.length };
  });
}

function pending(db: Db, actor: Actor, id: string): Row {
  const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as Row | undefined;
  if (!row) throw new Refusal(404, 'No such request');
  if (row.state !== 'pending') throw new Refusal(409, `This request is already ${row.state}.`);
  if (row.requester === actor.name) throw new Refusal(403, 'Another person must decide. You asked for this fix.');
  return row;
}

/** Approve means apply. In MOCK the "fix" only changes sample rows; it is recorded as a TEST approval. */
export function approve(db: Db, actor: Actor, id: string) {
  return tx(db, () => {
    pending(db, actor, id);
    const at = new Date().toISOString();
    const items = db.prepare('SELECT finding_id AS id, revision FROM request_items WHERE request_id = ?').all(id) as Item[];
    const read = db.prepare('SELECT status, revision FROM findings WHERE id = ?');
    const changed = items.filter(i => { const f = read.get(i.id) as { status: string; revision: number }; return f.status !== 'requested' || f.revision !== i.revision; });
    if (changed.length) {
      // The estate moved since the request. Nothing is applied; the request is retired and the findings are free again.
      db.prepare("UPDATE findings SET status = 'open' WHERE status = 'requested' AND id IN (SELECT finding_id FROM request_items WHERE request_id = ?)").run(id);
      db.prepare("UPDATE requests SET state = 'stale', approver = ?, decided_at = ?, result = ? WHERE id = ?").run(actor.name, at, JSON.stringify({ changed: changed.length }), id);
      record(db, actor, { at, action: 'retired', kind: 'request', id, request: id, detail: { changed: changed.length } });
      return { id, state: 'stale', fixed: 0 };
    }
    record(db, actor, { at, action: 'approved', kind: 'request', id, request: id, detail: { count: items.length, note: 'TEST approval by a sample person' } });
    const fix = db.prepare("UPDATE findings SET status = 'fixed', fixed_at = ?, revision = revision + 1 WHERE id = ? AND revision = ?");
    for (const item of items) {
      record(db, actor, { at, action: 'approved', kind: 'finding', id: item.id, request: id, detail: { note: 'TEST approval by a sample person' } });
      if (Number(fix.run(at, item.id, item.revision).changes) !== 1) throw new Error('Fix was not applied');
      record(db, { name: 'Sample fix', role: 'viewer' }, { at, action: 'fixed', kind: 'finding', id: item.id, request: id });
    }
    // Read back before saying "done".
    const fixed = (db.prepare("SELECT count(*) AS n FROM findings WHERE status = 'fixed' AND id IN (SELECT finding_id FROM request_items WHERE request_id = ?)").get(id) as { n: number }).n;
    if (fixed !== items.length) throw new Error('Readback failed');
    for (const item of items) record(db, { name: 'Sample re-check', role: 'viewer' }, { at, action: 're-checked', kind: 'finding', id: item.id, request: id, detail: { result: 'compliant' } });
    db.prepare("UPDATE requests SET state = 'done', approver = ?, decided_at = ?, result = ? WHERE id = ?").run(actor.name, at, JSON.stringify({ fixed }), id);
    return { id, state: 'done', fixed };
  });
}

export function reject(db: Db, actor: Actor, id: string, why: unknown) {
  const reason = typeof why === 'string' ? why.trim() : '';
  if (reason.length < 3 || reason.length > 500) throw new Refusal(400, 'Write a reason (3 to 500 characters).');
  return tx(db, () => {
    pending(db, actor, id);
    const at = new Date().toISOString();
    const items = db.prepare('SELECT finding_id AS id FROM request_items WHERE request_id = ?').all(id) as { id: string }[];
    db.prepare("UPDATE findings SET status = 'open' WHERE status = 'requested' AND id IN (SELECT finding_id FROM request_items WHERE request_id = ?)").run(id);
    db.prepare("UPDATE requests SET state = 'rejected', approver = ?, decided_at = ?, decision_reason = ? WHERE id = ?").run(actor.name, at, reason, id);
    for (const item of items) record(db, actor, { at, action: 'rejected', kind: 'finding', id: item.id, request: id, detail: { reason } });
    record(db, actor, { at, action: 'rejected', kind: 'request', id, request: id, detail: { reason } });
    return { id, state: 'rejected' };
  });
}

const SUMMARY = `SELECT q.*, (SELECT count(*) FROM request_items i WHERE i.request_id = q.id) AS count,
  (SELECT group_concat(title, ' · ') FROM (SELECT DISTINCT f.title FROM request_items i JOIN findings f ON f.id = i.finding_id WHERE i.request_id = q.id LIMIT 2)) AS titles FROM requests q`;

export default {
  id: 'requests',
  migrations: [SCHEMA],
  seedMock(db) {
    const data = mockData();
    for (const seed of seedRequests(data)) propose(db, { name: seed.requester, role: 'ops' }, { reason: seed.reason, ids: seed.items }, seed.created_at, seed.id);
  },
  routes(api) {
    api.get('/requests', c => {
      const state = c.req.query('state');
      const data = state ? c.var.db.prepare(`${SUMMARY} WHERE q.state = ? ORDER BY q.created_at DESC LIMIT 200`).all(state) : c.var.db.prepare(`${SUMMARY} ORDER BY q.created_at DESC LIMIT 200`).all();
      return c.json({ data, total: data.length });
    });
    api.get('/requests/:id', c => {
      const request = c.var.db.prepare(`${SUMMARY} WHERE q.id = ?`).get(c.req.param('id'));
      if (!request) throw new Refusal(404, 'No such request');
      const items = c.var.db.prepare(`SELECT r.id, r.title, r.resource, r.account, r.severity, r.status, i.revision FROM request_items i JOIN finding_rows r ON r.id = i.finding_id WHERE i.request_id = ? ORDER BY r.id LIMIT ?`).all(c.req.param('id'), MAX_ITEMS);
      return c.json({ request, items });
    });
    api.post('/requests', need('requests.create'), async c => c.json(propose(c.var.db, c.var.actor, await c.req.json().catch(() => ({}))), 201));
    api.post('/requests/:id/approve', need('requests.decide'), c => {
      const result=approve(c.var.db,c.var.actor,c.req.param('id'));
      return result.state==='stale'?c.json({...result,error:'Selection changed. Refresh first.'},409):c.json(result);
    });
    api.post('/requests/:id/reject', need('requests.decide'), async c => c.json(reject(c.var.db, c.var.actor, c.req.param('id'), (await c.req.json().catch(() => ({}))).reason)));
  },
} satisfies ServerModule;
