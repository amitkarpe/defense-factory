import { DatabaseSync } from 'node:sqlite';
/** One place to add a resource type: its mock items per account. The UI, import and tests read this. */
export const TYPES = { S3: 1000, SG: 20, IAM: 20, EC2: 20 } as const;
/** One place to add a filter: a column here becomes a query parameter and a facet. */
export const FILTERS = ['account', 'type', 'finding'] as const;
export type Resource = { id: string; mode: 'MOCK' | 'LIVE'; account: string; type: string; name: string; finding: string; revision: number };
export function openStore(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS resources (id TEXT, mode TEXT, account TEXT, type TEXT, name TEXT, finding TEXT, revision INTEGER DEFAULT 1, PRIMARY KEY(mode,id));
    CREATE INDEX IF NOT EXISTS estate_filter ON resources(mode,account,type,finding);
    CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, mode TEXT, action TEXT, actor TEXT, detail TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  if (!db.prepare("SELECT 1 FROM resources WHERE mode='MOCK' LIMIT 1").get()) {
    const insert = db.prepare('INSERT INTO resources VALUES (?,?,?,?,?,?,1)');
    db.exec('BEGIN');
    try {
      for (let a = 1; a <= 10; a++) for (const [type,count] of Object.entries(TYPES)) {
        for (let n = 1; n <= count; n++) {
          const id = `mock-${a}-${type.toLowerCase()}-${String(n).padStart(4,'0')}`;
          insert.run(id,'MOCK',`Account ${String(a).padStart(2,'0')}`,type,id,(a+n)%3 === 0 ? 'Needs fix' : 'Compliant');
        }
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return db;
}
export function list(db: DatabaseSync, query: URLSearchParams) {
  const mode = query.get('mode') ?? 'MOCK';
  if (!['MOCK','LIVE'].includes(mode)) throw new Error('Invalid mode');
  const page = Number(query.get('page') ?? 1), size = Number(query.get('pageSize') ?? 25);
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(size) || size < 1 || size > 100) throw new Error('Invalid page');
  const sort = query.get('sort') ?? 'name', order = query.get('order') ?? 'asc';
  if (!['id','account','type','name','finding'].includes(sort) || !['asc','desc'].includes(order)) throw new Error('Invalid sort');
  const where = ['mode = ?'], args: string[] = [mode];
  for (const key of FILTERS) if (query.get(key)) { where.push(`${key} = ?`); args.push(query.get(key)!); }
  if (query.get('search')) { where.push('instr(lower(name),lower(?)) > 0'); args.push(query.get('search')!.slice(0,200)); }
  const clause = where.join(' AND ');
  const total = db.prepare(`SELECT count(*) AS total FROM resources WHERE ${clause}`).get(...args)!.total;
  const data = db.prepare(`SELECT * FROM resources WHERE ${clause} ORDER BY ${sort} ${order}, id ASC LIMIT ? OFFSET ?`).all(...args,size,(page-1)*size);
  return {data,total,page,pageSize:size,mode};
}
export function facets(db: DatabaseSync, mode: string) {
  if (!['MOCK','LIVE'].includes(mode)) throw new Error('Invalid mode');
  const out: Record<string,string[]> = {};
  for (const key of FILTERS) out[key] = db.prepare(`SELECT DISTINCT ${key} AS v FROM resources WHERE mode = ? ORDER BY v`).all(mode).map(r => String(r.v));
  const total = db.prepare('SELECT count(*) AS n FROM resources WHERE mode = ?').get(mode)!.n as number;
  return {mode,total,facets:out};
}
