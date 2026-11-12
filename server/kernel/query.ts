// One safe way to list, count and facet a table. A module gives a spec; no query text ever comes from the page.
import { Refusal, type Db } from './db.ts';

type Arg = string | number;
export interface ListSpec {
  /** Table or view to read. */
  from: string;
  /** Public sort name -> SQL column or expression. */
  sort: Record<string, string>;
  defaultSort: [string, 'asc' | 'desc'];
  /** Public filter name -> SQL column. `a,b` means "a or b". Each one is also a facet. */
  filters: Record<string, string>;
  /** Columns the free-text search looks in. */
  search: string[];
  /** Named filters with their own SQL, for example due=overdue. Return null to refuse the value. */
  special?: Record<string, (value: string) => { sql: string; args: Arg[] } | null>;
  /** The last sort key, so the order never changes between two calls. */
  tie: string;
}
export type Query = Record<string, string | undefined>;

const PAGING = new Set(['offset', 'limit', 'sort', 'order', 'q']);

function where(spec: ListSpec, query: Query, skip?: string) {
  const parts: string[] = [], args: Arg[] = [];
  for (const [key, raw] of Object.entries(query)) {
    if (raw === undefined || raw === '' || PAGING.has(key) || key === skip) continue;
    if (Object.hasOwn(spec.filters,key)) {
      const values = raw.split(',').slice(0, 50);
      parts.push(`${spec.filters[key]} IN (${values.map(() => '?').join(',')})`); args.push(...values);
    } else if (spec.special && Object.hasOwn(spec.special,key)) {
      const part = spec.special[key](raw);
      if (!part) throw new Refusal(400, `Unknown value for ${key}`);
      parts.push(part.sql); args.push(...part.args);
    } else throw new Refusal(400, `Unknown filter: ${key}`);
  }
  const text = query.q?.trim().slice(0, 100);
  if (text) { parts.push(`(${spec.search.map(c => `instr(lower(${c}), lower(?)) > 0`).join(' OR ')})`); args.push(...spec.search.map(() => text)); }
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', args };
}

function int(raw: string | undefined, fallback: number, min: number, max: number, name: string) {
  const n = raw === undefined ? fallback : Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Refusal(400, `Invalid ${name}`);
  return n;
}

export function list(db: Db, spec: ListSpec, query: Query) {
  const offset = int(query.offset, 0, 0, 10_000_000, 'offset'), limit = int(query.limit, 100, 1, 200, 'limit');
  const sort = query.sort ?? spec.defaultSort[0], order = query.order ?? spec.defaultSort[1];
  if (!Object.hasOwn(spec.sort,sort) || (order !== 'asc' && order !== 'desc')) throw new Refusal(400, 'Invalid sort');
  const w = where(spec, query);
  const total = (db.prepare(`SELECT count(*) AS n FROM ${spec.from} ${w.sql}`).get(...w.args) as { n: number }).n;
  const data = db.prepare(`SELECT * FROM ${spec.from} ${w.sql} ORDER BY ${spec.sort[sort]} ${order}, ${spec.tie} LIMIT ? OFFSET ?`).all(...w.args, limit, offset);
  return { data, total };
}

/** For each filter: its values and counts, with all the other filters applied. */
export function facets(db: Db, spec: ListSpec, query: Query) {
  const out: Record<string, { value: string; count: number }[]> = {};
  for (const [name, column] of Object.entries(spec.filters)) {
    const w = where(spec, query, name);
    out[name] = db.prepare(`SELECT ${column} AS value, count(*) AS count FROM ${spec.from} ${w.sql} GROUP BY ${column} ORDER BY count DESC, value`).all(...w.args) as { value: string; count: number }[];
  }
  return out;
}

/** Every row that matches, up to `cap` + 1 (so the caller can refuse "too many"). */
export function matching<T>(db: Db, spec: ListSpec, query: Query, columns: string, cap: number): T[] {
  const w = where(spec, query);
  return db.prepare(`SELECT ${columns} FROM ${spec.from} ${w.sql} ORDER BY ${spec.tie} LIMIT ?`).all(...w.args, cap + 1) as T[];
}
