// What is selected in a grid: some rows, or "all that match" (the server expands that), minus the ones unticked.
export type Selection<T> = { all: false; rows: Map<string, T> } | { all: true; except: Map<string, T> };
export const none = <T,>(): Selection<T> => ({ all: false, rows: new Map() });
export const isSelected = <T,>(s: Selection<T>, id: string) => (s.all ? !s.except.has(id) : s.rows.has(id));
export const count = <T,>(s: Selection<T>, total: number) => (s.all ? Math.max(0, total - s.except.size) : s.rows.size);
export function toggle<T extends { id: string }>(s: Selection<T>, row: T): Selection<T> {
  const map = new Map(s.all ? s.except : s.rows);
  if (!map.delete(row.id)) map.set(row.id, row);
  return s.all ? { all: true, except: map } : { all: false, rows: map };
}
