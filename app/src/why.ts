// The "always show why" switch (Goal 14). Off by default: the sentence stays hidden until a click, as in the interview.
// The choice is kept in the browser only. The header switch and each fix card read the same value.
import { useSyncExternalStore } from "react";

const KEY = "defense-factory.always-why";
const listeners = new Set<() => void>();

function read(): boolean {
  try { return localStorage.getItem(KEY) === "on"; } catch { return false; }
}
let value = read();

export function setAlwaysWhy(on: boolean): void {
  value = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* the choice holds until a reload */ }
  listeners.forEach((l) => l());
}

export function useAlwaysWhy(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => value, () => false);
}
