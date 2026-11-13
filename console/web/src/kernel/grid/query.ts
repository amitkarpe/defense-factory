// What a grid asks for: free text, filters and one sort. The page's address holds it, so a reload, the Back
// button and a shared link give the same list. This file has no React and no kit code in it.
import { joinValues, splitValues } from '../../../../contract/values.ts';

export type Order = 'asc' | 'desc';
export interface GridQuery {
  q: string;
  filters: Record<string, string[]>;
  sort: string;
  order: Order;
  columns?: string[];
}
/** What a list allows. The page module's columns and filters give it. */
export interface Shape {
  sorts: readonly string[];
  filters: readonly string[];
  defaultSort: { sort: string; order: Order };
  columns?: readonly string[];
}

/** Reads the address. A name that the list does not know is left out, and never sent to the server. */
export function readQuery(params: URLSearchParams, shape: Shape): GridQuery {
  const sort = params.get('sort') ?? '';
  const known = shape.sorts.includes(sort);
  const order = params.get('order');
  const filters: Record<string, string[]> = {};
  for (const name of shape.filters) {
    const values = splitValues(params.get(name) ?? '').filter(Boolean);
    if (values.length) filters[name] = [...new Set(values)].sort();
  }
  return {
    q: (params.get('q') ?? '').slice(0, 200),
    filters,
    sort: known ? sort : shape.defaultSort.sort,
    order: known && (order === 'asc' || order === 'desc') ? order : shape.defaultSort.order,
    ...(shape.columns && params.has('columns')
      ? {
          columns: [
            ...new Set((params.get('columns') ?? '').split(',').filter((id) => shape.columns!.includes(id))),
          ],
        }
      : {}),
  };
}

/** Writes the address. The default sort is not written, so the plain address is the plain list. */
export function writeQuery(query: GridQuery, shape: Shape): URLSearchParams {
  const params = new URLSearchParams(narrowOf(query));
  if (query.columns?.length) params.set('columns', query.columns.join(','));
  if (query.sort !== shape.defaultSort.sort || query.order !== shape.defaultSort.order) {
    params.set('sort', query.sort);
    params.set('order', query.order);
  }
  return params;
}

/** Only what narrows the list: the search and the filters. A selection of "all matching" names this. */
export function narrowOf(query: GridQuery): Record<string, string> {
  const out: Record<string, string> = {};
  if (query.q) out.q = query.q;
  for (const name of Object.keys(query.filters).sort()) {
    if (query.filters[name].length) out[name] = joinValues(query.filters[name]);
  }
  return out;
}

export const narrowKey = (query: GridQuery): string => JSON.stringify(narrowOf(query));
export const queryKey = (query: GridQuery): string => `${narrowKey(query)} ${query.sort} ${query.order}`;
export const isNarrowed = (query: GridQuery): boolean => Object.keys(narrowOf(query)).length > 0;

/** A click on a column's title: first that column's natural order, then the other one. */
export function nextSort(query: GridQuery, sort: string, first: Order = 'asc'): GridQuery {
  const order: Order = query.sort === sort ? (query.order === 'asc' ? 'desc' : 'asc') : first;
  return { ...query, sort, order };
}

/** Ticks or unticks one value of a filter. */
export function toggleFilter(query: GridQuery, name: string, value: string): GridQuery {
  const now = query.filters[name] ?? [];
  const next = now.includes(value) ? now.filter((v) => v !== value) : [...now, value].sort();
  const filters = { ...query.filters, [name]: next };
  if (!next.length) delete filters[name];
  return { ...query, filters };
}
