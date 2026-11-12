// The console grid. The server filters, sorts and counts; this draws only the rows in view and asks for pages of 100 as they scroll in.
// (The Estate tab of Goal 39 pages with Previous/Next; 12,000 rows need this instead.)
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useList, type BaseRecord, type CrudFilters } from '@refinedev/core';
import { useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { Button, Check, cn } from '../ui.tsx';
import { Skeleton } from './parts.tsx';

export const PAGE = 100;
export interface Column<T> { id: string; header: string; width: string; sort?: string; cell: (row: T) => ReactNode }
type Sort = { field: string; order: 'asc' | 'desc' };
/** Some rows, or "all that match" (the server expands that) minus the ones unticked. */
export type Selection<T> = { all: false; rows: Map<string, T> } | { all: true; except: Map<string, T> };
export const none = <T,>(): Selection<T> => ({ all: false, rows: new Map() });
export const isSelected = <T,>(s: Selection<T>, id: string) => (s.all ? !s.except.has(id) : s.rows.has(id));
export const count = <T,>(s: Selection<T>, total: number) => (s.all ? Math.max(0, total - s.except.size) : s.rows.size);
export function toggle<T extends { id: string }>(s: Selection<T>, row: T): Selection<T> {
  const map = new Map(s.all ? s.except : s.rows);
  if (!map.delete(row.id)) map.set(row.id, row);
  return s.all ? { all: true, except: map } : { all: false, rows: map };
}
const keep = <T,>(previous: T) => previous; // the old rows stay on screen while a new answer loads

interface Props<T> {
  resource: string; filters: CrudFilters; sort: Sort; onSort: (sort: Sort) => void; columns: Column<T>[]; rowHeight: number; label: string;
  selection: Selection<T>; onToggle: (row: T) => void; onToggleAll: () => void; onOpen: (row: T) => void; empty: ReactNode;
}
export function VirtualGrid<T extends BaseRecord & { id: string }>({ resource, filters, sort, onSort, columns, rowHeight, label, selection, onToggle, onToggleAll, onOpen, empty }: Props<T>) {
  const scroller = useRef<HTMLDivElement>(null);
  const sorters = [sort];
  const first = useList<T>({ resource, filters, sorters, pagination: { currentPage: 1, pageSize: PAGE }, queryOptions: { placeholderData: keep, retry: 1 }, errorNotification: false });
  const total = first.result.total ?? 0;
  const virtualizer = useVirtualizer({ count: total, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 8 });
  useEffect(() => { virtualizer.measure(); }, [rowHeight, virtualizer]);
  const key = JSON.stringify([filters, sort]);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [key]);
  const items = virtualizer.getVirtualItems(), pages = [...new Set(items.map(i => Math.floor(i.index / PAGE)))];
  const template = `3.25rem ${columns.map(c => c.width).join(' ')}`;

  if (first.query.isError && !first.query.data) return (
    <div role="alert" className="grid flex-1 place-items-center rounded-2xl border-2 border-dashed border-line p-10 text-center"><div className="space-y-3">
      <p className="text-lg font-bold">The findings could not be loaded</p><p className="text-muted">{first.query.error.message}</p><Button variant="go" onClick={() => void first.query.refetch()}>Retry</Button></div></div>
  );
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div className={cn('absolute inset-x-0 top-0 z-20 h-1 bg-go transition-opacity', first.query.isFetching ? 'animate-pulse opacity-100' : 'opacity-0')} />
      <div ref={scroller} data-testid="grid" role="grid" aria-label={label} aria-rowcount={total} className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[60rem]">
          <div role="row" className="sticky top-0 z-10 grid items-center border-b border-line bg-surface-2 text-xs font-bold tracking-wide text-muted uppercase" style={{ gridTemplateColumns: template, height: 40 }}>
            <div className="flex scale-75 cursor-pointer justify-center" data-testid="select-all-matching" onClick={onToggleAll}><span className="pointer-events-none"><Check label="Select all that match" checked={selection.all || selection.rows.size > 0} onChange={() => {}} /></span></div>
            {columns.map(c => {
              const active = c.sort === sort.field;
              return <div key={c.id} role="columnheader" aria-sort={active ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined} className="truncate px-2">
                {c.sort ? <button className={cn('uppercase hover:text-ink', active && 'text-ink')} onClick={() => onSort({ field: c.sort!, order: active && sort.order === 'asc' ? 'desc' : 'asc' })}>{c.header} {active ? (sort.order === 'asc' ? '↑' : '↓') : '↕'}</button> : c.header}
              </div>;
            })}
          </div>
          {first.query.isLoading ? <div aria-busy="true">{Array.from({ length: 12 }, (_, i) => <SkeletonRow key={i} template={template} height={rowHeight} columns={columns.length} />)}</div>
            : total === 0 ? <div className="grid place-items-center p-12 text-center">{empty}</div>
            : <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
                {pages.map(page => <PageRows<T> key={page} page={page} items={items.filter(i => Math.floor(i.index / PAGE) === page)} resource={resource} filters={filters} sorters={sorters}
                  columns={columns} template={template} selection={selection} onToggle={onToggle} onOpen={onOpen} dim={first.query.isPlaceholderData} />)}
              </div>}
        </div>
      </div>
    </div>
  );
}
function SkeletonRow({ template, height, columns, style }: { template: string; height: number; columns: number; style?: React.CSSProperties }) {
  return <div className="grid items-center border-b border-line" style={{ gridTemplateColumns: template, height, ...style }}><div />{Array.from({ length: columns }, (_, i) => <div key={i} className="px-2"><Skeleton className="h-4" style={{ width: `${45 + ((i * 37) % 40)}%` }} /></div>)}</div>;
}
interface PageProps<T> { page: number; items: VirtualItem[]; resource: string; filters: CrudFilters; sorters: Sort[]; columns: Column<T>[]; template: string; selection: Selection<T>; onToggle: (row: T) => void; onOpen: (row: T) => void; dim: boolean }
/** One page of 100 rows. It asks for its data only after it stayed in view a moment, so a fast scroll does not ask for every page it passes. */
function PageRows<T extends BaseRecord & { id: string }>({ page, items, resource, filters, sorters, columns, template, selection, onToggle, onOpen, dim }: PageProps<T>) {
  const [settled, setSettled] = useState(page === 0);
  useEffect(() => { const timer = setTimeout(() => setSettled(true), 80); return () => clearTimeout(timer); }, []);
  const { result } = useList<T>({ resource, filters, sorters, pagination: { currentPage: page + 1, pageSize: PAGE }, queryOptions: { enabled: settled, retry: 1, placeholderData: page === 0 ? keep : undefined }, errorNotification: false });
  return items.map(item => {
    const row = result.data?.[item.index - page * PAGE];
    const style = { position: 'absolute' as const, top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)` };
    if (!row) return <SkeletonRow key={item.key} template={template} height={item.size} columns={columns.length} style={style} />;
    const ticked = isSelected(selection, row.id);
    return (
      <div key={item.key} role="row" data-testid="grid-row" aria-rowindex={item.index + 1} aria-selected={ticked} tabIndex={0} onClick={() => onOpen(row)}
        onKeyDown={e => { if (e.target === e.currentTarget && e.key === 'Enter') onOpen(row); }}
        className={cn('grid cursor-pointer items-center border-b border-line text-sm hover:bg-surface-2', ticked && 'bg-brand-soft', dim && 'opacity-60')} style={{ ...style, gridTemplateColumns: template, height: item.size }}>
        <div className="flex scale-75 justify-center" onClick={e => e.stopPropagation()}><Check label={`Select ${row.id}`} checked={ticked} onChange={() => onToggle(row)} /></div>
        {columns.map(c => <div key={c.id} role="gridcell" className="truncate px-2">{c.cell(row)}</div>)}
      </div>
    );
  });
}
