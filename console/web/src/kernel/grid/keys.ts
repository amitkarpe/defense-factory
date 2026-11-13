// What a key means in a grid (G10): arrows, Page, Home, End move; Shift with a move also selects;
// Space ticks; Enter opens the detail. This file has no React and no kit code in it.
export type Intent =
  { kind: 'move'; to: number; extend: boolean } | { kind: 'tick' } | { kind: 'open' } | { kind: 'none' };

export interface Key {
  key: string;
  shift: boolean;
}

/** `at`: the active row. `total`: the rows of the list. `screen`: how many rows one screen shows. */
export function intentOf(key: Key, at: number, total: number, screen: number): Intent {
  if (total <= 0) return { kind: 'none' };
  const step = Math.max(1, screen - 1);
  const moves: Record<string, number> = {
    ArrowDown: at + 1,
    ArrowUp: at - 1,
    PageDown: at + step,
    PageUp: at - step,
    Home: 0,
    End: total - 1,
  };
  if (Object.hasOwn(moves, key.key)) {
    const to = Math.min(total - 1, Math.max(0, moves[key.key]));
    return { kind: 'move', to, extend: key.shift };
  }
  if (key.key === ' ') return { kind: 'tick' };
  if (key.key === 'Enter') return { kind: 'open' };
  return { kind: 'none' };
}
