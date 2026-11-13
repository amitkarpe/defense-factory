// The keyboard of a grid (G10). One row is the active one: it has the focus, and the keys start from it.
// What a key means is in keys.ts. No kit code.
import { useCallback, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { intentOf } from './keys.ts';

export interface GridKeys {
  /** The active row, always inside the list. */
  active: number;
  setActive(index: number): void;
  /** For the grid element. It returns true when the key moved the active row. */
  onKeyDown(event: KeyboardEvent<HTMLElement>): boolean;
  /** The view writes here how many rows one screen shows, for Page Up and Page Down. */
  screen: RefObject<number>;
}

export function useGridKeys(options: {
  total: number;
  /** Space on a row. */
  onTick(index: number): void;
  /** Enter on a row. */
  onOpen(index: number): void;
  /** Shift with a move: every row from `from` to `to` is selected. */
  onExtend(from: number, to: number): void;
}): GridKeys {
  const { total, onTick, onOpen, onExtend } = options;
  const [wanted, setActive] = useState(0);
  const active = Math.min(wanted, Math.max(0, total - 1));
  const screen = useRef(10);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      if (event.ctrlKey || event.metaKey || event.altKey) return false;
      const target = event.target as HTMLElement;
      const row = target.closest('[data-index]');
      if (!row) return false;
      const intent = intentOf({ key: event.key, shift: event.shiftKey }, active, total, screen.current);
      // A button or a box inside the row keeps its own Space and Enter.
      if (intent.kind === 'none' || (target !== row && intent.kind !== 'move')) return false;
      event.preventDefault();
      if (intent.kind === 'tick') onTick(active);
      if (intent.kind === 'open') onOpen(active);
      if (intent.kind !== 'move') return false;
      if (intent.extend) onExtend(active, intent.to);
      setActive(intent.to);
      return true;
    },
    [active, total, onTick, onOpen, onExtend],
  );
  return { active, setActive, onKeyDown, screen };
}
