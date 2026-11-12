// The grid's state lives in the URL: the same text is the API query and a saved view. A link is a view.
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

/** Keys that are about the page, not the data. They are not sent to the server. */
const PAGE_KEYS = new Set(['view', 'hide']);

export function useGridQuery(defaultSort: { field: string; order: 'asc' | 'desc' }) {
  const [params, setParams] = useSearchParams();
  const all = useMemo(() => Object.fromEntries(params), [params]);
  /** Filters only: no sort, no page keys. */
  const filters = useMemo(() => Object.fromEntries(Object.entries(all).filter(([k]) => !PAGE_KEYS.has(k) && k !== 'sort' && k !== 'order')), [all]);
  const sort = useMemo(() => ({ field: all.sort ?? defaultSort.field, order: (all.order === 'desc' ? 'desc' : all.order === 'asc' ? 'asc' : defaultSort.order) as 'asc' | 'desc' }), [all.sort, all.order, defaultSort.field, defaultSort.order]);
  const hidden = useMemo(() => new Set((all.hide ?? '').split(',').filter(Boolean)), [all.hide]);

  /** Change keys; an empty value removes the key. A change to the data leaves the named view. */
  const set = useCallback((changes: Record<string, string | null>, keepView = false) => {
    setParams(prev => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) { if (value === null || value === '') next.delete(key); else next.set(key, value); }
      if (!keepView) next.delete('view');
      return next;
    }, { replace: true });
  }, [setParams]);
  const clear = useCallback(() => setParams(prev => { const next = new URLSearchParams(); for (const k of ['sort', 'order', 'hide']) if (prev.get(k)) next.set(k, prev.get(k)!); return next; }, { replace: true }), [setParams]);
  /** The state to save as a view: everything except the view's own name. */
  const state = useMemo(() => { const p = new URLSearchParams(params); p.delete('view'); p.sort(); return p.toString(); }, [params]);
  return { all, filters, sort, hidden, set, clear, state, view: all.view };
}
