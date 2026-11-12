// The app has no router. This is the smallest one: the address is the state, so a link opens the same screen and reload works.
import { useMemo, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());
addEventListener('popstate', notify);

export function go(to: string, replace = false) { history[replace ? 'replaceState' : 'pushState'](null, '', to); notify(); }
export function useRoute() {
  const href = useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => location.pathname + location.search);
  return useMemo(() => { const url = new URL(href, location.origin); return { href, path: url.pathname, query: url.searchParams }; }, [href]);
}
export const ALL_OPEN = '/findings?status=open,requested&sort=due&order=asc&view=all-open';
