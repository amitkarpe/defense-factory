/** A saved question, never a selection or an identity. Values stay arrays, so commas are lossless. */
export interface SavedGridState {
  q: string;
  filters: Record<string, string[]>;
  sort: string;
  order: 'asc' | 'desc';
  columns: string[];
}
export interface SavedView {
  id: string;
  owner: string;
  list: string;
  name: string;
  state: SavedGridState;
  revision: number;
}
