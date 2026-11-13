// Which pages of the list to load. The rule "one revision on screen" is in cache.ts; this hook gives a
// view one cache for one question, and keeps asking whether the source changed. No kit code.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { GridCache, type Load } from './cache.ts';

/** How often an open grid asks for the revision. */
export const POLL_MS = 5000;

/** `load` must be a new function when the question changes (filter, search, sort, or who asks). */
export function useGridRange<T>(load: Load<T>): GridCache<T> {
  const cache = useMemo(() => new GridCache<T>(load), [load]);
  useSyncExternalStore(cache.subscribe, () => cache.version);
  // Another question is another cache. The view reads only the cache of the question on screen, so a late
  // page of the old filter is never shown (G4).
  useEffect(() => {
    cache.want(0, 0);
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void cache.check();
    }, POLL_MS);
    return () => clearInterval(poll);
  }, [cache]);
  return cache;
}
