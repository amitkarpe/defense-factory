// What is selected in one grid. Some lines by id stay selected when the sort changes. Another filter or
// search starts with nothing selected: a hidden line is never part of an action. No kit code.
import { useCallback, useMemo, useState } from 'react';
import { allMatching, count, isSelected, NONE, tick, type Selection } from './selection.ts';

export interface SelectionState {
  selection: Selection;
  isSelected(id: string): boolean;
  /** How many lines an action would get, for a list of `total` lines. */
  count(total: number): number;
  /** Ticks or unticks one line. Without `on` the line changes side. */
  tick(id: string, on?: boolean): void;
  /** Everything that matches the question on screen, at this revision. */
  selectAll(rev: string): void;
  clear(): void;
}

/**
 * `narrow`: the search and the filters of the grid, as the server's `select` reads them. `who`: the person who
 * acts. Another person starts with nothing selected: nobody acts on a selection that somebody else made.
 */
export function useSelection(narrow: Record<string, string>, who: string): SelectionState {
  const key = JSON.stringify([who, narrow]);
  const [state, setState] = useState<{ key: string; selection: Selection }>({ key, selection: NONE });
  // Another question or another person: the selection is cleared, not hidden. It does not come back with
  // the old question or the old person.
  if (state.key !== key) setState({ key, selection: NONE });
  const selection = state.key === key ? state.selection : NONE;
  const change = useCallback(
    (next: (now: Selection) => Selection) =>
      setState((old) => ({ key, selection: next(old.key === key ? old.selection : NONE) })),
    [key],
  );
  return useMemo(
    () => ({
      selection,
      isSelected: (id) => isSelected(selection, id),
      count: (total) => count(selection, total),
      tick: (id, on) => change((now) => tick(now, id, on)),
      selectAll: (rev) =>
        change(() => allMatching((JSON.parse(key) as [string, Record<string, string>])[1], rev)),
      clear: () => change(() => NONE),
    }),
    [selection, change, key],
  );
}
