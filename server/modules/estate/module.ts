// The spine: accounts, resources, rules and findings. Every feature module writes findings; every screen reads them here.
import { Refusal, type Db } from '../../kernel/db.ts';
import { AUDIT_MIGRATION, trail } from '../../kernel/audit.ts';
import { facets, list, type ListSpec } from '../../kernel/query.ts';
import { POLICY } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { mockData, NOW, PEOPLE, SLA_DAYS } from '../../../docs/foundation/proto-kit/mockdata.ts';
import { FEATURES } from '../features.ts';

const DAY = 86_400_000;
/** The mock estate has a fixed "now", so numbers and screenshots do not move. LIVE would use the clock. */
export const now = () => Date.parse(NOW);
const iso = (ms: number) => new Date(ms).toISOString();

const SCHEMA = `
CREATE TABLE accounts (id TEXT PRIMARY KEY, alias TEXT NOT NULL UNIQUE, env TEXT NOT NULL) STRICT;
CREATE TABLE resources (id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), type TEXT NOT NULL, name TEXT NOT NULL, region TEXT NOT NULL, owner TEXT NOT NULL) STRICT;
CREATE TABLE rules (id TEXT PRIMARY KEY, module TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL, severity TEXT NOT NULL, why TEXT NOT NULL, expected TEXT NOT NULL, found TEXT NOT NULL, fix TEXT NOT NULL) STRICT;
CREATE TABLE findings (
  id TEXT PRIMARY KEY, module TEXT NOT NULL, rule TEXT NOT NULL REFERENCES rules(id), title TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical','high','medium','low')),
  status TEXT NOT NULL CHECK (status IN ('open','requested','fixed','accepted')),
  resource_id TEXT NOT NULL REFERENCES resources(id), first_seen TEXT NOT NULL, due_at TEXT NOT NULL, fixed_at TEXT,
  revision INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE INDEX findings_status ON findings (status, severity, due_at);
CREATE INDEX findings_resource ON findings (resource_id);
CREATE INDEX findings_module ON findings (module, status);
-- What the grid reads: one flat row per finding.
CREATE VIEW finding_rows AS SELECT f.id, f.module, f.rule, f.title, f.severity, f.status, f.first_seen, f.due_at, f.fixed_at, f.revision,
  CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END AS severity_rank,
  r.id AS resource_id, r.name AS resource, r.type, r.region, r.owner, a.alias AS account, a.env
  FROM findings f JOIN resources r ON r.id = f.resource_id JOIN accounts a ON a.id = r.account_id;
`;

export const FINDINGS: ListSpec = {
  from: 'finding_rows', tie: 'id ASC', defaultSort: ['due', 'asc'],
  sort: { severity: 'severity_rank', title: 'title', resource: 'resource', type: 'type', account: 'account', module: 'module', status: 'status', due: 'due_at', first_seen: 'first_seen', id: 'id' },
  filters: { module: 'module', severity: 'severity', status: 'status', account: 'account', type: 'type', owner: 'owner', rule: 'rule' },
  search: ['title', 'resource', 'id'],
  special: {
    request: value => /^REQ-\d{4,}$/.test(value) ? {sql:'id IN (SELECT finding_id FROM request_items WHERE request_id = ?)',args:[value]} : null,
    fixed: value => value === '7d' ? {sql:"status = 'fixed' AND fixed_at >= ?",args:[iso(now()-7*DAY)]} : null,
    due: value => value === 'overdue' ? { sql: "status IN ('open','requested') AND due_at < ?", args: [iso(now())] }
      : value === '7d' ? { sql: "status IN ('open','requested') AND due_at >= ? AND due_at < ?", args: [iso(now()), iso(now() + 7 * DAY)] } : null,
  },
};

const n = (db: Db, sql: string, ...args: (string | number)[]) => (db.prepare(`SELECT count(*) AS n FROM findings WHERE ${sql}`).get(...args) as { n: number }).n;
const OPEN = "status IN ('open','requested')";

/** The numbers of the management overview, in one call. */
export function overview(db: Db) {
  const t = now(), week = iso(t - 7 * DAY), twoWeeks = iso(t - 14 * DAY), today = iso(t), month = iso(t - 30 * DAY);
  const opened7 = n(db, 'first_seen >= ?', week), fixed7 = n(db, 'fixed_at >= ?', week), fixedBefore = n(db, 'fixed_at >= ? AND fixed_at < ?', twoWeeks, week);
  const tiles = {
    open: { value: n(db, OPEN), delta: opened7 - fixed7 },
    critical: { value: n(db, `${OPEN} AND severity = 'critical'`), delta: n(db, "severity = 'critical' AND first_seen >= ?", week) - n(db, "severity = 'critical' AND fixed_at >= ?", week) },
    overdue: { value: n(db, `${OPEN} AND due_at < ?`, today), delta: n(db, `${OPEN} AND due_at >= ? AND due_at < ?`, week, today) },
    due7: { value: n(db, `${OPEN} AND due_at >= ? AND due_at < ?`, today, iso(t + 7 * DAY)), delta: 0 },
    fixed7: { value: fixed7, delta: fixed7 - fixedBefore },
  };
  // Days are Singapore days (UTC+8).
  const perDay = (column: string) => new Map((db.prepare(`SELECT date(${column}, '+8 hours') AS day, count(*) AS n FROM findings WHERE ${column} >= ? GROUP BY day`).all(month) as { day: string; n: number }[]).map(r => [r.day, r.n]));
  const opened = perDay('first_seen'), fixed = perDay('fixed_at');
  const trend = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(t + 8 * 3_600_000 - (30 - i) * DAY).toISOString().slice(0, 10);
    return { day, opened: opened.get(day) ?? 0, fixed: fixed.get(day) ?? 0 };
  });
  const byModule = db.prepare(`SELECT module, severity, count(*) AS n FROM findings WHERE ${OPEN} GROUP BY module, severity`).all();
  const topAccounts = db.prepare(`SELECT account, env, sum(severity = 'critical') AS critical, sum(severity = 'high') AS high FROM finding_rows
    WHERE ${OPEN} AND severity IN ('critical','high') GROUP BY account ORDER BY critical + high DESC, account LIMIT 5`).all();
  const resources = (db.prepare('SELECT count(*) AS n FROM resources').get() as { n: number }).n;
  const accounts = (db.prepare('SELECT count(*) AS n FROM accounts').get() as { n: number }).n;
  return { now: NOW, tiles, trend, byModule, topAccounts, resources, accounts, findings: n(db, '1') };
}

/** One finding with everything the detail screen shows. */
export function detail(db: Db, id: string) {
  const finding = db.prepare('SELECT * FROM finding_rows WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!finding) throw new Refusal(404, 'No such finding');
  const rule = db.prepare('SELECT * FROM rules WHERE id = ?').get(String(finding.rule));
  const request = db.prepare(`SELECT q.* FROM requests q JOIN request_items i ON i.request_id = q.id WHERE i.finding_id = ? ORDER BY q.created_at DESC LIMIT 1`).get(id) ?? null;
  const timeline = [
    { seq: 0, at: finding.first_seen, actor: `${FEATURES.find(f => f.id === finding.module)?.label ?? finding.module} check`, role: 'system', action: 'found', detail: '{}' },
    ...trail(db, 'finding', id),
  ];
  // History from before this page existed has no audit line; say so, do not invent one.
  if (finding.status === 'fixed' && !timeline.some(e => e.action === 'fixed')) timeline.push({ seq: 0, at: finding.fixed_at, actor: 'Sample history', role: 'system', action: 'fixed', detail: '{}' });
  return { finding, rule, request, timeline, slaDays: SLA_DAYS[finding.severity as keyof typeof SLA_DAYS] };
}

export default {
  id: 'estate',
  migrations: [SCHEMA, AUDIT_MIGRATION],
  seedMock(db) {
    const data = mockData();
    const account = db.prepare('INSERT INTO accounts VALUES (?, ?, ?)'), resource = db.prepare('INSERT INTO resources VALUES (?, ?, ?, ?, ?, ?)');
    const rule = db.prepare('INSERT INTO rules VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'), finding = db.prepare('INSERT INTO findings VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const a of data.accounts) account.run(a.id, a.alias, a.env);
    for (const r of data.resources) resource.run(r.id, r.account_id, r.type, r.name, r.region, r.owner);
    for (const r of data.rules) rule.run(r.id, r.module, r.type, r.title, r.severity, r.why, r.expected, r.found, r.fix);
    // Each feature module brings its own findings. In MOCK they come from the shared sample estate.
    for (const feature of FEATURES) for (const f of feature.collectMock(data))
      finding.run(f.id, f.module, f.rule, f.title, f.severity, f.status, f.resource_id, f.first_seen, f.due_at, f.fixed_at, f.revision);
  },
  routes(api) {
    api.get('/meta', c => c.json({ mode: c.var.mode, now: NOW, people: PEOPLE, actor: c.var.actor, policy: POLICY, modules: FEATURES.map(({ id, label }) => ({ id, label })) }));
    api.get('/overview', c => c.json(overview(c.var.db)));
    api.get('/findings', c => c.json(list(c.var.db, FINDINGS, c.req.query())));
    api.get('/findings/facets', c => {
      const {due: _due,...rest}=c.req.query();
      return c.json({...facets(c.var.db,FINDINGS,c.req.query()),due:['overdue','7d'].map(value=>({value,count:list(c.var.db,FINDINGS,{...rest,due:value,limit:'1'}).total}))});
    });
    api.get('/findings/:id', c => c.json(detail(c.var.db, c.req.param('id'))));
  },
} satisfies ServerModule;
