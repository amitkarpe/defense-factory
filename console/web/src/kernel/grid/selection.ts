// What is selected in a grid (docs/foundation/M1.md, section 5.2): some lines by their ids, or everything
// that matches a question at one revision, without the unticked lines. The server decides again when an
// action runs. This file has no React and no kit code in it.
export type Selection =
  | { all: false; ids: ReadonlySet<string> }
  | { all: true; except: ReadonlySet<string>; query: Record<string, string>; rev: string };

export const NONE: Selection = { all: false, ids: new Set() };

export const isSelected = (s: Selection, id: string): boolean => (s.all ? !s.except.has(id) : s.ids.has(id));

/** How many lines an action would get. `total` is the count of the question on screen. */
export const count = (s: Selection, total: number): number =>
  s.all ? Math.max(0, total - s.except.size) : s.ids.size;

function withId(ids: ReadonlySet<string>, id: string, there: boolean): Set<string> {
  const next = new Set(ids);
  if (there) next.add(id);
  else next.delete(id);
  return next;
}

/** Ticks or unticks one line. `on` says which; without it the line changes side. */
export function tick(s: Selection, id: string, on: boolean = !isSelected(s, id)): Selection {
  if (s.all) return { ...s, except: withId(s.except, id, !on) };
  return { all: false, ids: withId(s.ids, id, on) };
}

/** Everything that matches this question, at this revision. */
export const allMatching = (query: Record<string, string>, rev: string): Selection => ({
  all: true,
  except: new Set(),
  query,
  rev,
});

/** The body that the server's `select` reads. */
export function forServer(
  s: Selection,
): { ids: string[] } | { all: true; query: Record<string, string>; except: string[]; rev: string } {
  if (s.all) return { all: true, query: s.query, except: [...s.except].sort(), rev: s.rev };
  return { ids: [...s.ids].sort() };
}
