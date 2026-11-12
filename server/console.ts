// Goal 40 prototype A: the console API (overview, findings grid, requests, saved views) added to the Estate server.
// It follows the Goal 39 pattern: one file, the same SQLite store, the same events table. Mock data only.
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { mockData, seedRequests, NOW, PEOPLE, SLA_DAYS, type Role } from '../docs/foundation/proto-kit/mockdata.ts';

type Arg = string | number;
type Actor = { name: string; role: Role };
type Query = Record<string, string | undefined>;
type Item = { id: string; revision: number };
export class Refusal extends Error { status: 400 | 401 | 403 | 404 | 409; constructor(status: 400 | 401 | 403 | 404 | 409, message: string) { super(message); this.status = status; } }

const DAY = 86_400_000, MAX_ITEMS = 500, OPEN = "status IN ('open','requested')";
const now = () => Date.parse(NOW), iso = (ms: number) => new Date(ms).toISOString();
/** Who may do what. The page reads this table from /api/meta; the server enforces it. */
export const POLICY: Record<string, Role[]> = { 'views.save': ['ops', 'manager'], 'requests.create': ['ops'], 'requests.decide': ['manager'] };
const MODULES = [['compliance', 'Compliance'], ['patching', 'Patching'], ['cost', 'Cost'], ['monitoring', 'Monitoring']].map(([id, label]) => ({ id, label }));

function tx<T>(db: DatabaseSync, work: () => T): T {
  if (db.isTransaction) return work();
  db.exec('BEGIN IMMEDIATE');
  try { const out = work(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function consoleSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS console_resources (id TEXT PRIMARY KEY, account TEXT NOT NULL) STRICT; -- every resource, also one with no finding (the name 'resources' is taken by Goal 39)
    CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, module TEXT, why TEXT, expected TEXT, found TEXT, fix TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY, module TEXT NOT NULL, rule TEXT NOT NULL, title TEXT NOT NULL, severity TEXT NOT NULL, severity_rank INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open','requested','fixed','accepted')), first_seen TEXT NOT NULL, due_at TEXT NOT NULL, fixed_at TEXT,
      revision INTEGER NOT NULL DEFAULT 1, resource_id TEXT NOT NULL, resource TEXT NOT NULL, type TEXT NOT NULL, region TEXT NOT NULL, owner TEXT NOT NULL, account TEXT NOT NULL, env TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS findings_status ON findings (status, severity, due_at);
    CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, state TEXT NOT NULL, requester TEXT NOT NULL, approver TEXT, reason TEXT NOT NULL, decision_reason TEXT, created_at TEXT NOT NULL, decided_at TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS request_items (request_id TEXT NOT NULL, finding_id TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY (request_id, finding_id)) STRICT;
    CREATE INDEX IF NOT EXISTS request_items_finding ON request_items (finding_id);
    CREATE TABLE IF NOT EXISTS views (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT, builtin INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 100, state TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;`);
  // The Goal 39 events table gets three columns, so one finding's lines can be read back.
  const columns = new Set(db.prepare('PRAGMA table_info(events)').all().map(c => String(c.name)));
  for (const column of ['role', 'target', 'request']) if (!columns.has(column)) db.exec(`ALTER TABLE events ADD COLUMN ${column} TEXT`);
  db.exec('CREATE INDEX IF NOT EXISTS events_target ON events (target, seq)');
  if (db.prepare('SELECT 1 FROM findings LIMIT 1').get()) return;
  tx(db, () => {
    const data = mockData(), account = new Map(data.accounts.map(a => [a.id, a])), resource = new Map(data.resources.map(r => [r.id, r]));
    const rule = db.prepare('INSERT INTO rules VALUES (?,?,?,?,?,?)'), finding = db.prepare('INSERT INTO findings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const every = db.prepare('INSERT INTO console_resources VALUES (?,?)');
    for (const r of data.resources) every.run(r.id, account.get(r.account_id)!.alias);
    for (const r of data.rules) rule.run(r.id, r.module, r.why, r.expected, r.found, r.fix);
    for (const f of data.findings) {
      const r = resource.get(f.resource_id)!, a = account.get(r.account_id)!;
      finding.run(f.id, f.module, f.rule, f.title, f.severity, ['critical', 'high', 'medium', 'low'].indexOf(f.severity), f.status, f.first_seen, f.due_at, f.fixed_at, f.revision, r.id, r.name, r.type, r.region, r.owner, a.alias, a.env);
    }
    const view = db.prepare('INSERT INTO views VALUES (?,?,NULL,1,?,?,?)');
    [['all-open', 'All open', 'status=open,requested&sort=due&order=asc'], ['critical-high', 'Critical and high, open', 'status=open,requested&severity=critical,high&sort=severity&order=asc'],
      ['overdue', 'Overdue', 'due=overdue&sort=due&order=asc'], ['waiting', 'Waiting for approval', 'status=requested&sort=due&order=asc']].forEach(([id, name, state], i) => view.run(id, name, i + 1, state, NOW));
    for (const seed of seedRequests(data)) propose(db, { name: seed.requester, role: 'ops' }, { reason: seed.reason, ids: seed.items }, seed.created_at, seed.id);
  });
}

function record(db: DatabaseSync, actor: Actor, action: string, target: string, request: string | null, detail: unknown = {}, at = new Date().toISOString()) {
  db.prepare('INSERT INTO events (mode, action, actor, detail, at, role, target, request) VALUES (?,?,?,?,?,?,?,?)').run('MOCK', action, actor.name, JSON.stringify(detail), at, actor.role, target, request);
}

// --- the grid: filter, sort and count on the server; no query text ever comes from the page ---
const SORT: Record<string, string> = { severity: 'severity_rank', title: 'title', resource: 'resource', type: 'type', account: 'account', module: 'module', status: 'status', due: 'due_at', first_seen: 'first_seen', id: 'id' };
const FILTERS = ['module', 'severity', 'status', 'account', 'type'] as const;
const PAGING = new Set(['offset', 'limit', 'sort', 'order', 'q']);
function where(query: Query, skip?: string) {
  const parts: string[] = [], args: Arg[] = [];
  for (const [key, raw] of Object.entries(query)) {
    if (!raw || PAGING.has(key) || key === skip) continue;
    if ((FILTERS as readonly string[]).includes(key)) { const values = raw.split(',').slice(0, 50); parts.push(`${key} IN (${values.map(() => '?').join(',')})`); args.push(...values); }
    else if (key === 'due' && raw === 'overdue') { parts.push(`${OPEN} AND due_at < ?`); args.push(iso(now())); }
    else if (key === 'due' && raw === '7d') { parts.push(`${OPEN} AND due_at >= ? AND due_at < ?`); args.push(iso(now()), iso(now() + 7 * DAY)); }
    else throw new Refusal(400, `Unknown filter: ${key}`);
  }
  const text = query.q?.trim().slice(0, 100);
  if (text) { parts.push('(instr(lower(title), lower(?)) > 0 OR instr(lower(resource), lower(?)) > 0 OR instr(lower(id), lower(?)) > 0)'); args.push(text, text, text); }
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', args };
}
function int(raw: string | undefined, fallback: number, min: number, max: number) {
  const n = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Refusal(400, 'Invalid page');
  return n;
}
export function listFindings(db: DatabaseSync, query: Query) {
  const offset = int(query.offset, 0, 0, 10_000_000), limit = int(query.limit, 100, 1, 200), sort = query.sort ?? 'due', order = query.order ?? 'asc';
  if (!(sort in SORT) || (order !== 'asc' && order !== 'desc')) throw new Refusal(400, 'Invalid sort');
  const w = where(query);
  const total = (db.prepare(`SELECT count(*) AS n FROM findings ${w.sql}`).get(...w.args) as { n: number }).n;
  return { data: db.prepare(`SELECT * FROM findings ${w.sql} ORDER BY ${SORT[sort]} ${order}, id ASC LIMIT ? OFFSET ?`).all(...w.args, limit, offset), total };
}
export function facets(db: DatabaseSync, query: Query) {
  const out: Record<string, unknown[]> = {};
  for (const key of FILTERS) { const w = where(query, key); out[key] = db.prepare(`SELECT ${key} AS value, count(*) AS count FROM findings ${w.sql} GROUP BY ${key} ORDER BY count DESC, value`).all(...w.args); }
  return out;
}

const n = (db: DatabaseSync, sql: string, ...args: Arg[]) => (db.prepare(`SELECT count(*) AS n FROM findings WHERE ${sql}`).get(...args) as { n: number }).n;
export function overview(db: DatabaseSync) {
  const t = now(), week = iso(t - 7 * DAY), today = iso(t), month = iso(t - 30 * DAY);
  const opened7 = n(db, 'first_seen >= ?', week), fixed7 = n(db, 'fixed_at >= ?', week);
  const tiles = {
    open: { value: n(db, OPEN), delta: opened7 - fixed7 },
    critical: { value: n(db, `${OPEN} AND severity = 'critical'`), delta: n(db, "severity = 'critical' AND first_seen >= ?", week) - n(db, "severity = 'critical' AND fixed_at >= ?", week) },
    overdue: { value: n(db, `${OPEN} AND due_at < ?`, today), delta: n(db, `${OPEN} AND due_at >= ? AND due_at < ?`, week, today) },
    due7: { value: n(db, `${OPEN} AND due_at >= ? AND due_at < ?`, today, iso(t + 7 * DAY)), delta: 0 },
    fixed7: { value: fixed7, delta: fixed7 - n(db, 'fixed_at >= ? AND fixed_at < ?', iso(t - 14 * DAY), week) },
  };
  const perDay = (column: string) => new Map((db.prepare(`SELECT date(${column}, '+8 hours') AS day, count(*) AS n FROM findings WHERE ${column} >= ? GROUP BY day`).all(month) as { day: string; n: number }[]).map(r => [r.day, r.n]));
  const opened = perDay('first_seen'), fixed = perDay('fixed_at');
  const trend = Array.from({ length: 30 }, (_, i) => { const day = new Date(t + 8 * 3_600_000 - (30 - i) * DAY).toISOString().slice(0, 10); return { day, opened: opened.get(day) ?? 0, fixed: fixed.get(day) ?? 0 }; });
  return {
    now: NOW, tiles, trend, findings: n(db, '1'),
    byModule: db.prepare(`SELECT module, severity, count(*) AS n FROM findings WHERE ${OPEN} GROUP BY module, severity`).all(),
    topAccounts: db.prepare(`SELECT account, env, sum(severity = 'critical') AS critical, sum(severity = 'high') AS high FROM findings WHERE ${OPEN} AND severity IN ('critical','high') GROUP BY account ORDER BY critical + high DESC, account LIMIT 5`).all(),
    resources: (db.prepare('SELECT count(*) AS n FROM console_resources').get() as { n: number }).n,
    accounts: (db.prepare('SELECT count(DISTINCT account) AS n FROM console_resources').get() as { n: number }).n,
  };
}

export function detail(db: DatabaseSync, id: string) {
  const finding = db.prepare('SELECT * FROM findings WHERE id = ?').get(id);
  if (!finding) throw new Refusal(404, 'No such finding');
  const label = MODULES.find(m => m.id === finding.module)?.label ?? String(finding.module);
  const timeline: unknown[] = [{ at: finding.first_seen, actor: `${label} check`, role: 'system', action: 'found', detail: '{}' },
    ...db.prepare('SELECT seq, at, actor, role, action, request AS request_id, detail FROM events WHERE target = ? ORDER BY seq').all(id)];
  if (finding.status === 'fixed' && !timeline.some(e => (e as { action: string }).action === 'fixed')) timeline.push({ at: finding.fixed_at, actor: 'Sample history', role: 'system', action: 'fixed', detail: '{}' });
  return {
    finding, timeline, slaDays: SLA_DAYS[finding.severity as keyof typeof SLA_DAYS], rule: db.prepare('SELECT * FROM rules WHERE id = ?').get(finding.rule as string),
    request: db.prepare('SELECT q.* FROM requests q JOIN request_items i ON i.request_id = q.id WHERE i.finding_id = ? ORDER BY q.created_at DESC LIMIT 1').get(id) ?? null,
  };
}

// --- requests: an ops engineer asks; a manager who is another person approves; then the mock fix and a re-check ---
const reasonOf = (raw: unknown) => { const reason = typeof raw === 'string' ? raw.trim() : ''; if (reason.length < 3 || reason.length > 500) throw new Refusal(400, 'Write a reason (3 to 500 characters).'); return reason; };
export function propose(db: DatabaseSync, actor: Actor, input: { reason?: unknown; ids?: unknown; filter?: unknown; except?: unknown }, at = new Date().toISOString(), fixedId?: string) {
  const reason = reasonOf(input.reason);
  let items: Item[];
  if (input.filter && typeof input.filter === 'object') {
    const except = new Set(Array.isArray(input.except) ? input.except.slice(0, MAX_ITEMS).map(String) : []), w = where({ ...(input.filter as Query), status: 'open' });
    items = (db.prepare(`SELECT id, revision FROM findings ${w.sql} ORDER BY id LIMIT ?`).all(...w.args, MAX_ITEMS + except.size + 1) as Item[]).filter(i => !except.has(i.id));
  } else if (Array.isArray(input.ids)) items = input.ids.map(i => ({ id: String(i?.id), revision: Number(i?.revision) }));
  else throw new Refusal(400, 'Select findings first.');
  if (items.length < 1) throw new Refusal(400, 'No open finding is selected.');
  if (items.length > MAX_ITEMS) throw new Refusal(400, `One request holds up to ${MAX_ITEMS} findings. Narrow the filter, or select fewer.`);
  if (new Set(items.map(i => i.id)).size !== items.length) throw new Refusal(400, 'A finding is selected twice.');
  return tx(db, () => {
    const read = db.prepare('SELECT status, revision FROM findings WHERE id = ?');
    for (const item of items) {
      const row = read.get(item.id);
      if (!row) throw new Refusal(400, `No such finding: ${item.id}`);
      if (row.status !== 'open') throw new Refusal(409, `${item.id} is not open any more. Refresh first.`);
      if (row.revision !== item.revision) throw new Refusal(409, 'Selection changed. Refresh first.');
    }
    const last = (db.prepare('SELECT max(CAST(substr(id, 5) AS INTEGER)) AS n FROM requests').get() as { n: number | null }).n ?? 0, id = fixedId ?? `REQ-${String(last + 1).padStart(4, '0')}`;
    db.prepare('INSERT INTO requests (id, state, requester, reason, created_at) VALUES (?,?,?,?,?)').run(id, 'pending', actor.name, reason, at);
    const add = db.prepare('INSERT INTO request_items VALUES (?,?,?)'), mark = db.prepare("UPDATE findings SET status = 'requested' WHERE id = ?");
    for (const item of items) { add.run(id, item.id, item.revision); mark.run(item.id); record(db, actor, 'requested', item.id, id, { reason }, at); }
    record(db, actor, 'requested', id, id, { count: items.length, reason }, at);
    return { id, count: items.length };
  });
}
function pending(db: DatabaseSync, actor: Actor, id: string) {
  const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
  if (!row) throw new Refusal(404, 'No such request');
  if (row.state !== 'pending') throw new Refusal(409, `This request is already ${row.state}.`);
  if (row.requester === actor.name) throw new Refusal(403, 'Another person must decide. You asked for this fix.');
}
const release = (db: DatabaseSync, id: string) => db.prepare("UPDATE findings SET status = 'open' WHERE status = 'requested' AND id IN (SELECT finding_id FROM request_items WHERE request_id = ?)").run(id);
export function approve(db: DatabaseSync, actor: Actor, id: string) {
  return tx(db, () => {
    pending(db, actor, id);
    const at = new Date().toISOString(), items = db.prepare('SELECT finding_id AS id, revision FROM request_items WHERE request_id = ?').all(id) as Item[];
    const read = db.prepare('SELECT status, revision FROM findings WHERE id = ?');
    if (items.some(i => { const f = read.get(i.id)!; return f.status !== 'requested' || f.revision !== i.revision; })) {
      release(db, id); db.prepare("UPDATE requests SET state = 'stale', approver = ?, decided_at = ? WHERE id = ?").run(actor.name, at, id);
      record(db, actor, 'retired', id, id, {}, at); return { id, state: 'stale', fixed: 0 };
    }
    record(db, actor, 'approved', id, id, { count: items.length, note: 'TEST approval by a sample person' }, at);
    const fix = db.prepare("UPDATE findings SET status = 'fixed', fixed_at = ?, revision = revision + 1 WHERE id = ? AND revision = ?");
    for (const item of items) {
      record(db, actor, 'approved', item.id, id, { note: 'TEST approval by a sample person' }, at);
      if (Number(fix.run(at, item.id, item.revision).changes) !== 1) throw new Error('Fix was not applied');
      record(db, { name: 'Sample fix', role: 'viewer' }, 'fixed', item.id, id, {}, at);
    }
    const fixed = (db.prepare("SELECT count(*) AS n FROM findings WHERE status = 'fixed' AND id IN (SELECT finding_id FROM request_items WHERE request_id = ?)").get(id) as { n: number }).n;
    if (fixed !== items.length) throw new Error('Readback failed');
    for (const item of items) record(db, { name: 'Sample re-check', role: 'viewer' }, 're-checked', item.id, id, { result: 'compliant' }, at);
    db.prepare("UPDATE requests SET state = 'done', approver = ?, decided_at = ? WHERE id = ?").run(actor.name, at, id);
    return { id, state: 'done', fixed };
  });
}
export function reject(db: DatabaseSync, actor: Actor, id: string, why: unknown) {
  const reason = reasonOf(why);
  return tx(db, () => {
    pending(db, actor, id);
    const at = new Date().toISOString();
    for (const item of db.prepare('SELECT finding_id AS id FROM request_items WHERE request_id = ?').all(id)) record(db, actor, 'rejected', String(item.id), id, { reason }, at);
    release(db, id); db.prepare("UPDATE requests SET state = 'rejected', approver = ?, decided_at = ?, decision_reason = ? WHERE id = ?").run(actor.name, at, reason, id);
    record(db, actor, 'rejected', id, id, { reason }, at);
    return { id, state: 'rejected' };
  });
}

const SUMMARY = `SELECT q.*, (SELECT count(*) FROM request_items i WHERE i.request_id = q.id) AS count, (SELECT min(finding_id) FROM request_items i WHERE i.request_id = q.id) AS first_finding,
  (SELECT group_concat(title, ' · ') FROM (SELECT DISTINCT f.title FROM request_items i JOIN findings f ON f.id = i.finding_id WHERE i.request_id = q.id LIMIT 2)) AS titles FROM requests q`;

/** The console routes. Mounted under /api by createApi; the CORS, loopback and origin checks of the Estate server apply. */
export function consoleApi(db: DatabaseSync) {
  consoleSchema(db);
  const api = new Hono<{ Variables: { actor: Actor } }>();
  api.use('*', async (c, next) => {
    const actor = PEOPLE.find(p => p.name === c.req.header('x-df-person'));
    if (!actor) throw new Refusal(401, 'Choose a person first.');
    c.set('actor', actor); await next();
  });
  const need = (action: string) => (actor: Actor) => { if (!POLICY[action].includes(actor.role)) throw new Refusal(403, `Your role (${actor.role}) cannot do this.`); return actor; };
  const body = async (c: { req: { json: () => Promise<unknown> } }) => (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  api.get('/meta', c => c.json({ mode: 'MOCK', now: NOW, people: PEOPLE, actor: c.var.actor, policy: POLICY, modules: MODULES }));
  api.get('/overview', c => c.json(overview(db)));
  api.get('/findings', c => c.json(listFindings(db, c.req.query())));
  api.get('/findings/facets', c => c.json(facets(db, c.req.query())));
  api.get('/findings/:id', c => c.json(detail(db, c.req.param('id'))));
  api.get('/views', c => { const data = db.prepare('SELECT id, name, owner, builtin, state FROM views WHERE builtin = 1 OR owner = ? ORDER BY builtin DESC, position, created_at').all(c.var.actor.name); return c.json({ data, total: data.length }); });
  api.post('/views', async c => {
    const actor = need('views.save')(c.var.actor), input = await body(c), name = typeof input.name === 'string' ? input.name.trim() : '', state = typeof input.state === 'string' ? input.state : '';
    if (name.length < 1 || name.length > 40 || state.length > 1000) throw new Refusal(400, 'Give the view a name (1 to 40 characters).');
    const id = randomUUID();
    db.prepare('INSERT INTO views (id, name, owner, state, created_at) VALUES (?,?,?,?,?)').run(id, name, actor.name, state, new Date().toISOString());
    return c.json({ id, name, owner: actor.name, builtin: 0, state }, 201);
  });
  api.delete('/views/:id', c => {
    if (Number(db.prepare('DELETE FROM views WHERE id = ? AND builtin = 0 AND owner = ?').run(c.req.param('id'), need('views.save')(c.var.actor).name).changes) !== 1) throw new Refusal(404, 'You can delete only your own views.');
    return c.json({ ok: true });
  });
  api.get('/requests', c => {
    const state = c.req.query('state');
    const data = state ? db.prepare(`${SUMMARY} WHERE q.state = ? ORDER BY q.created_at DESC LIMIT 200`).all(state) : db.prepare(`${SUMMARY} ORDER BY q.created_at DESC LIMIT 200`).all();
    return c.json({ data, total: data.length });
  });
  api.get('/requests/:id', c => {
    const request = db.prepare(`${SUMMARY} WHERE q.id = ?`).get(c.req.param('id'));
    if (!request) throw new Refusal(404, 'No such request');
    return c.json({ request, items: db.prepare('SELECT f.id, f.title, f.resource, f.account, f.severity, f.status, i.revision FROM request_items i JOIN findings f ON f.id = i.finding_id WHERE i.request_id = ? ORDER BY f.id').all(c.req.param('id')) });
  });
  api.post('/requests', async c => c.json(propose(db, need('requests.create')(c.var.actor), await body(c)), 201));
  api.post('/requests/:id/approve', c => c.json(approve(db, need('requests.decide')(c.var.actor), c.req.param('id'))));
  api.post('/requests/:id/reject', async c => c.json(reject(db, need('requests.decide')(c.var.actor), c.req.param('id'), (await body(c)).reason)));
  api.onError((error, c) => error instanceof Refusal ? c.json({ error: error.message }, error.status) : (console.error('Console request failed:', error.name), c.json({ error: 'The server could not answer' }, 500)));
  return api;
}
