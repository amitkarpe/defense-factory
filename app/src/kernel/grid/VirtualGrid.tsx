// The one grid of the console. The server filters, sorts and counts; this draws only the rows in view.
// Rows are fetched in pages of 100 as they scroll into view, so row 11,000 costs the same as row 10.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useList, type BaseRecord, type CrudFilters } from '@refinedev/core';
import { keepPreviousData } from '@tanstack/react-query';
import { useVirtualizer, type VirtualItem } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from 'cn';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { isSelected, type Selection } from './selection.ts';

export const PAGE = 100;
export interface Column<T> { id: string; header: string; width: string; sort?: string; cell: (row: T) => ReactNode }
type Sort = { field: string; order: 'asc' | 'desc' };

interface Props<T> {
  resource: string; filters: CrudFilters; sort: Sort; onSort: (sort: Sort) => void;
  columns: Column<T>[]; rowHeight: number; label: string;
  selection: Selection<T>; onToggle: (row: T) => void; onToggleAll: () => void;
  onOpen: (row: T) => void;
  /** Shown when nothing matches: the page knows whether filters are on. */
  empty: ReactNode;
}

export function VirtualGrid<T extends BaseRecord & { id: string }>({ resource, filters, sort, onSort, columns, rowHeight, label, selection, onToggle, onToggleAll, onOpen, empty }: Props<T>) {
  const scroller = useRef<HTMLDivElement>(null);
  const sorters = [{ field: sort.field, order: sort.order }];
  const first = useList<T>({ resource, filters, sorters, pagination: { currentPage: 1, pageSize: PAGE }, queryOptions: { placeholderData: keepPreviousData, retry: 1 }, errorNotification: false });
  const total = first.result.total ?? 0;
  const virtualizer = useVirtualizer({ count: total, getScrollElement: () => scroller.current, estimateSize: () => rowHeight, overscan: 8 });
  useEffect(() => { virtualizer.measure(); }, [rowHeight, virtualizer]);
  // A new filter or sort starts at the top.
  const key = JSON.stringify([filters, sort]);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [key]);

  const items = virtualizer.getVirtualItems();
  const pages = [...new Set(items.map(i => Math.floor(i.index / PAGE)))];
  const template = `2.75rem ${columns.map(c => c.width).join(' ')}`;
  const allTicked = selection.all && selection.except.size === 0;

  if (first.query.isError && !first.query.data) return (
    <div role="alert" className="grid flex-1 place-items-center rounded-xl border border-dashed p-10 text-center">
      <div className="space-y-3">
        <p className="text-lg font-semibold">The findings could not be loaded</p>
        <p className="text-muted-foreground">{first.query.error.message}</p>
        <Button onClick={() => void first.query.refetch()}>Retry</Button>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
      {/* A thin line while a new answer loads; the old rows stay on screen. */}
      <div className={cn('absolute inset-x-0 top-0 z-20 h-0.5 bg-primary transition-opacity', first.query.isFetching ? 'animate-pulse opacity-100' : 'opacity-0')} />
      <div ref={scroller} data-testid="grid" role="grid" aria-label={label} aria-rowcount={total} className="min-h-0 flex-1 overflow-auto">
        <div className="min-w-[64rem]">
          <div role="row" className="sticky top-0 z-10 grid items-center border-b bg-muted/80 text-xs font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur" style={{ gridTemplateColumns: template, height: 36 }}>
            <div className="flex justify-center"><Checkbox aria-label="Select all that match" data-testid="select-all-matching" checked={allTicked ? true : selection.all || (!selection.all && selection.rows.size > 0) ? 'indeterminate' : false} onCheckedChange={onToggleAll} /></div>
            {columns.map(c => {
              const active = c.sort === sort.field;
              return (
                <div key={c.id} role="columnheader" aria-sort={active ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined} className="truncate px-2">
                  {c.sort ? (
                    <button className={cn('inline-flex items-center gap-1 uppercase hover:text-foreground', active && 'text-foreground')}
                      onClick={() => onSort({ field: c.sort!, order: active && sort.order === 'asc' ? 'desc' : 'asc' })}>
                      {c.header}{active ? (sort.order === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />}
                    </button>
                  ) : c.header}
                </div>
              );
            })}
          </div>

          {first.query.isLoading ? (
            <div aria-busy="true">{Array.from({ length: 14 }, (_, i) => <SkeletonRow key={i} template={template} height={rowHeight} columns={columns.length} />)}</div>
          ) : total === 0 ? (
            <div className="grid place-items-center p-14 text-center">{empty}</div>
          ) : (
            <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
              {pages.map(page => (
                <PageRows<T> key={page} page={page} items={items.filter(i => Math.floor(i.index / PAGE) === page)} resource={resource} filters={filters} sorters={sorters}
                  columns={columns} template={template} selection={selection} onToggle={onToggle} onOpen={onOpen} dim={first.query.isPlaceholderData} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SkeletonRow({ template, height, columns, style }: { template: string; height: number; columns: number; style?: React.CSSProperties }) {
  return (
    <div className="grid items-center border-b" style={{ gridTemplateColumns: template, height, ...style }}>
      <div />{Array.from({ length: columns }, (_, i) => <div key={i} className="px-2"><Skeleton className="h-3.5" style={{ width: `${45 + ((i * 37) % 40)}%` }} /></div>)}
    </div>
  );
}

interface PageProps<T> {
  page: number; items: VirtualItem[]; resource: string; filters: CrudFilters; sorters: { field: string; order: 'asc' | 'desc' }[];
  columns: Column<T>[]; template: string; selection: Selection<T>; onToggle: (row: T) => void; onOpen: (row: T) => void; dim: boolean;
}
/** One page of 100 rows. It asks for its data only after it stayed in view a moment, so a fast scroll does not ask for every page it passes. */
function PageRows<T extends BaseRecord & { id: string }>({ page, items, resource, filters, sorters, columns, template, selection, onToggle, onOpen, dim }: PageProps<T>) {
  const [settled, setSettled] = useState(page === 0);
  useEffect(() => { const timer = setTimeout(() => setSettled(true), 80); return () => clearTimeout(timer); }, []);
  const { result } = useList<T>({ resource, filters, sorters, pagination: { currentPage: page + 1, pageSize: PAGE }, queryOptions: { enabled: settled, retry: 1, placeholderData: page === 0 ? keepPreviousData : undefined }, errorNotification: false });
  const move = (event: KeyboardEvent<HTMLDivElement>, row: T) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter') onOpen(row);
    else if (event.key === ' ') { event.preventDefault(); onToggle(row); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const index = Number(event.currentTarget.getAttribute('aria-rowindex')) + (event.key === 'ArrowDown' ? 1 : -1);
      (event.currentTarget.closest('[role=grid]')?.querySelector(`[aria-rowindex="${index}"]`) as HTMLElement | null)?.focus();
    }
  };
  return items.map(item => {
    const row = result.data?.[item.index - page * PAGE];
    const style = { position: 'absolute' as const, top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)` };
    if (!row) return <SkeletonRow key={item.key} template={template} height={item.size} columns={columns.length} style={style} />;
    const ticked = isSelected(selection, row.id);
    return (
      <div key={item.key} role="row" data-testid="grid-row" aria-rowindex={item.index + 1} aria-selected={ticked} tabIndex={0}
        onClick={() => onOpen(row)} onKeyDown={e => move(e, row)}
        className={cn('grid cursor-pointer items-center border-b text-sm outline-none hover:bg-muted/60 focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', ticked && 'bg-accent/70', dim && 'opacity-60')}
        style={{ ...style, gridTemplateColumns: template, height: item.size }}>
        <div className="flex justify-center" onClick={e => e.stopPropagation()}><Checkbox aria-label={`Select ${row.id}`} checked={ticked} onCheckedChange={() => onToggle(row)} /></div>
        {columns.map(c => <div key={c.id} role="gridcell" className="truncate px-2">{c.cell(row)}</div>)}
      </div>
    );
  });
}
