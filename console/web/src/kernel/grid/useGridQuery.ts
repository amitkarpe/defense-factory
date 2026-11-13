// The grid's question lives in the page's address. No kit code.
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { readQuery, writeQuery, type GridQuery, type Shape } from './query.ts';

export function useGridQuery(shape: Shape): [GridQuery, (next: GridQuery) => void] {
  const [params, setParams] = useSearchParams();
  const text = params.toString();
  const query = useMemo(() => readQuery(new URLSearchParams(text), shape), [text, shape]);
  // A change of the question takes the place of the address before it: Back leaves the list.
  const set = useCallback(
    (next: GridQuery) => setParams(writeQuery(next, shape), { replace: true }),
    [setParams, shape],
  );
  return [query, set];
}
