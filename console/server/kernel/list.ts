// The list contract (docs/foundation/M1.md, section 5.2). One shape for every list of every module:
//   GET <path>?offset&limit&sort&order&q&<filter>=a,b   ->  { data, total, rev, asOf }   (a,b: contract/values.ts)
//   GET <path>/facets?q&<filter>=a,b                    ->  { facets, total, rev, asOf }
// and one way to say "these lines" for an action on a selection. The server decides again when the action runs.
import { splitValues } from '../../contract/values.ts';
import { Refusal, type Actor } from './auth.ts';
import type { Reader } from './db.ts';
import type { Handler, Kit } from './module.ts';

export const MAX_LIMIT = 200;
export const DEFAULT_LIMIT = 100;
export const CHANGED = 'The list changed since you selected. Look again, then select.';
const MAX_TEXT = 200;
const MAX_VALUES = 50;
/** The keys of the contract itself. A filter cannot have one of these names. `mode` belongs to the kernel. */
const PAGING = ['offset', 'limit', 'sort', 'order'];
const RESERVED = [...PAGING, 'q', 'mode'];
const NAME = /^[a-z][A-Za-z0-9]{0,29}$/;

export type Order = 'asc' | 'desc';
export interface ListDef<T> {
  /** Names one state of the source. It is asked on every request, so it must be cheap. */
  rev(read: Reader): string;
  /** Every row of that state, in the source's own order. That order is the tie-break of every sort. */
  rows(read: Reader): readonly T[];
  id(row: T): string;
  /** The sorts by name: the value that is compared. */
  sorts: Record<string, (row: T) => string | number>;
  /** The order when the request names none. */
  defaultSort: { sort: string; order: Order };
  /**
   * The filters by name: the row's value for it, or its values (a line names the person who wrote it and the
   * person who approved it). The request gives the wanted values: `kind=scan,patch`. One match is enough.
   * A filter gets the person too, so a value that person may not see is no value of the filter: the Audit's `who`
   * counts only the names on the line that reader sees (Goal 42, M3 slice 3.8). A filter that ignores it is fine.
   */
  filters: Record<string, (row: T, actor?: Actor) => string | readonly string[]>;
  /** Free text. It returns the matching rows in the order it got them. */
  search?(rows: readonly T[], q: string): readonly T[];
  /**
   * What this person may see of a row, applied to the rows of the answer only (the kept rows are for everybody,
   * so a sort and a count do not depend on who asks, unless a filter asks to). A row the person may see whole
   * comes back as it is.
   */
  show?(row: T, actor: Actor): T;
}

/** What narrows a list: free text and filters. The same text is the page's address and a selection's query. */
export interface Query {
  q: string;
  filters: Record<string, string[]>;
}
interface PageQuery extends Query {
  offset: number;
  limit: number;
  sort: string;
  order: Order;
}
export interface Page<T> {
  data: T[];
  total: number;
  /** One state of the source. Rows of two revisions are never one list. */
  rev: string;
  /** The time of this read. */
  asOf: string;
}
export interface Facets {
  /** For each filter: the values that the other filters and the search leave, with their counts. */
  facets: Record<string, { value: string; count: number }[]>;
  total: number;
  rev: string;
  asOf: string;
}
/** "These lines": by identity, or everything that matched a query at one revision, without the unticked ones. */
export type Selection =
  { ids: string[] } | { all: true; query: Record<string, string>; except: string[]; rev: string };

type Raw = Record<string, string[]>;
const each = (value: string | readonly string[]): readonly string[] =>
  typeof value === 'string' ? [value] : value;
const named = (key: string): string => (NAME.test(key) ? `"${key}"` : 'A key');

function parse<T>(def: ListDef<T>, raw: Raw, paging: boolean): PageQuery {
  const one = (key: string): string | undefined => {
    const values = raw[key];
    if (values === undefined) return undefined;
    if (values.length !== 1) throw new Refusal(400, `Give "${key}" once.`);
    return values[0];
  };
  const whole = (key: string, min: number, max: number, fallback: number): number => {
    const text = one(key);
    if (text === undefined) return fallback;
    if (!/^\d{1,9}$/.test(text) || Number(text) < min || Number(text) > max) {
      throw new Refusal(400, `"${key}" must be a whole number from ${min} to ${max}.`);
    }
    return Number(text);
  };

  const q = one('q') ?? '';
  if (q.length > MAX_TEXT) throw new Refusal(400, 'The search text is too long.');
  if (q && !def.search) throw new Refusal(400, 'This list has no search.');
  const sort = one('sort') ?? def.defaultSort.sort;
  if (!Object.hasOwn(def.sorts, sort)) throw new Refusal(400, 'This list has no such sort.');
  const order = one('order') ?? def.defaultSort.order;
  if (order !== 'asc' && order !== 'desc') throw new Refusal(400, '"order" must be asc or desc.');

  const filters: Record<string, string[]> = {};
  for (const key of Object.keys(raw)) {
    if (key === 'mode' || key === 'q') continue;
    if (PAGING.includes(key)) {
      if (!paging) throw new Refusal(400, `"${key}" has no meaning here.`);
      continue;
    }
    if (!Object.hasOwn(def.filters, key))
      throw new Refusal(400, `${named(key)} is not a filter of this list.`);
    const values = splitValues(one(key) ?? '');
    if (values.length > MAX_VALUES || values.some((value) => !value || value.length > MAX_TEXT)) {
      throw new Refusal(400, `Give "${key}" one to ${MAX_VALUES} values, with a comma between them.`);
    }
    filters[key] = values;
  }
  return {
    q,
    filters,
    sort,
    order,
    offset: whole('offset', 0, 999_999_999, 0),
    limit: whole('limit', 1, MAX_LIMIT, DEFAULT_LIMIT),
  };
}

// ---------- one state of the source ----------

interface State<T> {
  rev: string;
  rows: readonly T[];
  /** The last sorted answer, so the next pages of the same question cost no second sort. */
  view?: { key: string; all: readonly T[] };
}
/** Kept for each database door, so one definition never answers one database with the rows of another. */
const states = new WeakMap<Reader, WeakMap<object, State<unknown>>>();

function state<T>(def: ListDef<T>, read: Reader): State<T> {
  let mine = states.get(read);
  if (!mine) states.set(read, (mine = new WeakMap()));
  const kept = mine.get(def) as State<T> | undefined;
  const rev = def.rev(read);
  if (kept?.rev === rev) return kept;
  // The source can change between the two reads. Rows are kept only under the revision they belong to.
  for (let tries = 0; tries < 3; tries += 1) {
    const before = def.rev(read);
    const rows = def.rows(read);
    if (def.rev(read) === before) {
      const next: State<T> = { rev: before, rows };
      mine.set(def, next);
      return next;
    }
  }
  throw new Refusal(503, 'The list is changing right now. Try again.');
}

function narrow<T>(
  def: ListDef<T>,
  rows: readonly T[],
  query: Query,
  actor?: Actor,
  skip?: string,
): readonly T[] {
  let out = query.q && def.search ? def.search(rows, query.q) : rows;
  for (const [name, wanted] of Object.entries(query.filters)) {
    if (name === skip) continue;
    const value = def.filters[name];
    const values = new Set(wanted);
    out = out.filter((row) => each(value(row, actor)).some((v) => values.has(v)));
  }
  return out;
}

/** A total order (#230): numbers before text, and NaN before every other number. */
function compare(a: string | number, b: string | number): number {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number' && (Number.isNaN(a) || Number.isNaN(b)))
    return Number(Number.isNaN(b)) - Number(Number.isNaN(a));
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A total order: the sort's value, then the row's place in the source. The place wins a tie in both directions. */
function sorted<T>(def: ListDef<T>, rows: readonly T[], sort: string, order: Order): T[] {
  const key = def.sorts[sort];
  const direction = order === 'asc' ? 1 : -1;
  return rows
    .map((row, place) => ({ row, place, value: key(row) }))
    .sort((a, b) => compare(a.value, b.value) * direction || a.place - b.place)
    .map((entry) => entry.row);
}

// ---------- the three answers ----------

export function page<T>(def: ListDef<T>, read: Reader, raw: Raw, actor?: Actor): Page<T> {
  const query = parse(def, raw, true);
  const now = state(def, read);
  // A filter may count only what this person sees, so one person's sorted answer is not kept for another's.
  const key = JSON.stringify([
    query.q,
    query.filters,
    query.sort,
    query.order,
    actor?.name ?? '',
    actor?.role ?? '',
  ]);
  if (now.view?.key !== key) {
    now.view = {
      key,
      all: sorted(def, narrow(def, now.rows, query, actor), query.sort, query.order),
    };
  }
  const all = now.view.all;
  return {
    data: all.slice(query.offset, query.offset + query.limit),
    total: all.length,
    rev: now.rev,
    asOf: new Date().toISOString(),
  };
}

export function facets<T>(def: ListDef<T>, read: Reader, raw: Raw, actor?: Actor): Facets {
  const query = parse(def, raw, false);
  const { rev, rows } = state(def, read);
  const out: Facets['facets'] = {};
  for (const [name, value] of Object.entries(def.filters)) {
    // A filter's own ticks do not hide its other values: they are what the person can still tick.
    const counts = new Map<string, number>();
    for (const row of narrow(def, rows, query, actor, name)) {
      // A row with the same value twice counts once.
      // An empty value cannot be asked for (#230), so it is no choice of the filter.
      for (const v of new Set(each(value(row, actor)))) if (v !== '') counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    out[name] = [...counts]
      .map(([v, count]) => ({ value: v, count }))
      .sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  }
  return {
    facets: out,
    total: narrow(def, rows, query, actor).length,
    rev,
    asOf: new Date().toISOString(),
  };
}

const texts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_TEXT);

function shape(raw: unknown): Selection {
  const wrong = new Refusal(400, 'Say which lines: { ids } or { all, query, except, rev }.');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw wrong;
  const s = raw as Record<string, unknown>;
  const keys = Object.keys(s).sort().join(',');
  if (keys === 'ids') {
    if (!texts(s.ids) || !s.ids.length) throw wrong;
    return { ids: s.ids };
  }
  if (keys !== 'all,except,query,rev' || s.all !== true || !texts(s.except)) throw wrong;
  if (typeof s.rev !== 'string' || !s.rev || s.rev.length > MAX_TEXT) throw wrong;
  const query = s.query;
  if (!query || typeof query !== 'object' || Array.isArray(query)) throw wrong;
  if (Object.values(query).some((value) => typeof value !== 'string')) throw wrong;
  return { all: true, query: query as Record<string, string>, except: s.except, rev: s.rev };
}

/**
 * The lines of a selection, as they are now, in the source's order. It refuses (409) when the selection no
 * longer names what the person saw: an id is gone, or the source is at another revision. The count is not
 * the test: a set can lose one line and gain another and keep its count.
 */
export function select<T>(
  def: ListDef<T>,
  read: Reader,
  raw: unknown,
  actor?: Actor,
): { rows: T[]; rev: string } {
  const selection = shape(raw);
  const { rev, rows } = state(def, read);
  if ('ids' in selection) {
    const wanted = new Set(selection.ids);
    const found = rows.filter((row) => wanted.has(def.id(row)));
    const there = new Set(found.map((row) => def.id(row)));
    if (there.size !== wanted.size) throw new Refusal(409, CHANGED);
    return { rows: found, rev };
  }
  if (selection.rev !== rev) throw new Refusal(409, CHANGED);
  const query = parse(
    def,
    Object.fromEntries(Object.entries(selection.query).map(([k, v]) => [k, [v]])),
    false,
  );
  const except = new Set(selection.except);
  return { rows: narrow(def, rows, query, actor).filter((row) => !except.has(def.id(row))), rev };
}

/** For a module's handler of an action on a selection: the body is `{ selection }`. */
export async function selected<T>(
  c: Parameters<Handler>[0],
  def: ListDef<T>,
): Promise<{ rows: T[]; rev: string }> {
  const body: unknown = await c.req.json().catch(() => undefined);
  const selection =
    body && typeof body === 'object' ? (body as { selection?: unknown }).selection : undefined;
  return select(def, c.var.read, selection, c.var.actor);
}

/** Adds a list to a module: its pages and its facets, both behind the same action. */
export function listRoutes<T>(kit: Kit, path: string, action: string, def: ListDef<T>): void {
  for (const name of Object.keys(def.filters)) {
    if (RESERVED.includes(name) || !NAME.test(name))
      throw new Error(`${path}: "${name}" cannot be a filter.`);
  }
  if (!Object.hasOwn(def.sorts, def.defaultSort.sort)) {
    throw new Error(`${path}: the default sort "${def.defaultSort.sort}" is not one of its sorts.`);
  }
  kit.get(path, action, (c) => {
    const answer = page(def, c.var.read, c.req.queries(), c.var.actor);
    const show = def.show;
    return c.json(show ? { ...answer, data: answer.data.map((row) => show(row, c.var.actor)) } : answer);
  });
  kit.get(`${path}/facets`, action, (c) => c.json(facets(def, c.var.read, c.req.queries(), c.var.actor)));
}

/**
 * The revision of a list that is a table of this database. A module changes its tables only through a command
 * or a migration step, and the kernel writes an audit line in the same transaction as every command. So the
 * number of steps and the number of the last audit line move with every change, in the same transaction.
 * It moves for a change of any module: a list may be read again without need, and never too little.
 */
export function tableRev(read: Reader): string {
  const steps = read.get<{ n: number }>('SELECT COUNT(*) AS n FROM migrations')?.n ?? 0;
  const last = read.get<{ n: number }>('SELECT COALESCE(MAX(seq), 0) AS n FROM events')?.n ?? 0;
  return `${steps}.${last}`;
}
