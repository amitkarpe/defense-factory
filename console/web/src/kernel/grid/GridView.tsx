// The part that draws a grid. It has no logic of its own: the pages come from useGridRange, the ticks from
// useSelection and the keys from useGridKeys. Another kit changes this file and kernel/ui, and nothing else.
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Column } from '../module.ts';
import {
  Badge,
  Button,
  Checkbox,
  cx,
  RefreshIcon,
  Skeleton,
  SortDownIcon,
  SortIcon,
  SortUpIcon,
  time,
} from '../ui/index.ts';
import type { GridCache } from './cache.ts';
import type { Order } from './query.ts';
import type { GridKeys } from './useGridKeys.ts';

/** The view waits this long before it asks for rows, so a fast scroll does not ask for every page it passes. */
const SETTLE_MS = 80;
const WIDTHS = {
  narrow: 'var(--df-col-narrow)',
  medium: 'var(--df-col-medium)',
  wide: 'var(--df-col-wide)',
  fill: 'minmax(var(--df-col-medium), 1fr)',
};
const CHECK = 'var(--df-col-check)';

export interface GridViewProps<T> {
  /** What a screen reader calls the grid. */
  label: string;
  columns: readonly Column<T>[];
  cache: GridCache<T>;
  rowId(row: T): string;
  sort: { sort: string; order: Order };
  onSort(column: Column<T>): void;
  isSelected(id: string): boolean;
  /** Is everything that matches selected, is some of it, or nothing. */
  all: 'all' | 'some' | 'none';
  /** The words for the box in the title row: "Select all 4,800 lines that match". */
  allLabel: string;
  onAll(): void;
  onTick(row: T): void;
  onOpen(row: T): void;
  keys: GridKeys;
}

export function GridView<T>(props: GridViewProps<T>) {
  const { cache, columns, keys } = props;
  const total = cache.total ?? 0;
  const scroller = useRef<HTMLDivElement>(null);
  const titles = useRef<HTMLDivElement>(null);
  // The row height is a token (--df-row). The title row has the same height, so it is the measure.
  const [rowPx, setRowPx] = useState(40);
  useLayoutEffect(() => {
    const measure = () => titles.current && setRowPx(titles.current.offsetHeight || 40);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const active = keys.active;
  // The active row is always drawn, also when it is far out of view: it holds the focus.
  const rangeExtractor = useCallback(
    (range: Range) => {
      const rows = defaultRangeExtractor(range);
      if (active < range.count && !rows.includes(active)) rows.push(active);
      return rows.sort((a, b) => a - b);
    },
    [active],
  );
  const virtual = useVirtualizer({
    count: total,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowPx,
    overscan: 8,
    scrollMargin: rowPx,
    scrollPaddingStart: rowPx,
    rangeExtractor,
  });
  useLayoutEffect(() => virtual.measure(), [virtual, rowPx]);

  // Another question starts at the top.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [cache]);

  // Ask for the rows in view, when the view has settled.
  const first = virtual.range?.startIndex ?? 0;
  const last = virtual.range?.endIndex ?? 0;
  useEffect(() => {
    const timer = setTimeout(() => cache.want(first, last), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [cache, first, last, total]);

  keys.screen.current = Math.max(1, Math.floor((scroller.current?.clientHeight ?? rowPx * 11) / rowPx) - 1);
  // A key moved the active row: bring it in view and give it the focus. The row is drawn already.
  const moved = useRef(false);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (keys.onKeyDown(event)) moved.current = true;
  };
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    virtual.scrollToIndex(active, { align: 'auto' });
    scroller.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.focus({ preventScroll: true });
  }, [active, virtual]);

  const template = [CHECK, ...columns.map((column) => WIDTHS[column.width])].join(' ');
  const minWidth = `calc(${[CHECK, ...columns.map((c) => WIDTHS[c.width === 'fill' ? 'medium' : c.width])].join(' + ')})`;
  const cell = 'flex min-w-0 items-center px-3';

  return (
    <div
      ref={scroller}
      role="grid"
      aria-label={props.label}
      aria-rowcount={total + 1}
      aria-colcount={columns.length + 1}
      aria-multiselectable="true"
      aria-busy={cache.rev === null}
      onKeyDown={onKeyDown}
      className="relative min-h-64 flex-1 basis-0 overflow-auto rounded-lg border bg-card text-sm"
    >
      <div
        ref={titles}
        role="row"
        aria-rowindex={1}
        style={{ gridTemplateColumns: template, minWidth }}
        className="sticky top-0 z-10 grid h-row border-b bg-muted font-semibold"
      >
        <div role="columnheader" aria-colindex={1} className={cx(cell, 'justify-center')}>
          <Checkbox
            label={props.allLabel}
            checked={props.all === 'all'}
            some={props.all === 'some'}
            disabled={cache.rev === null || total === 0}
            onChange={props.onAll}
          />
        </div>
        {columns.map((column, index) => {
          const sorted = column.sort !== undefined && column.sort === props.sort.sort;
          const Mark = !sorted ? SortIcon : props.sort.order === 'asc' ? SortUpIcon : SortDownIcon;
          return (
            <div
              key={column.id}
              role="columnheader"
              aria-colindex={index + 2}
              aria-sort={
                column.sort === undefined
                  ? undefined
                  : !sorted
                    ? 'none'
                    : props.sort.order === 'asc'
                      ? 'ascending'
                      : 'descending'
              }
              className={cell}
            >
              {column.sort === undefined ? (
                <span className="truncate">{column.title}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => props.onSort(column)}
                  className="-mx-2 inline-flex h-control min-w-0 items-center gap-1 rounded-md px-2 hover:bg-card"
                >
                  <span className="truncate">{column.title}</span>
                  <Mark aria-hidden className={cx('size-4 shrink-0', !sorted && 'text-muted-foreground')} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div role="rowgroup" style={{ height: virtual.getTotalSize(), minWidth }} className="relative">
        {virtual.getVirtualItems().map((item) => {
          const state = cache.cell(item.index);
          const row = state.state === 'ready' ? state.row : null;
          const id = row ? props.rowId(row) : null;
          const selected = id !== null && props.isSelected(id);
          const problem = state.state === 'failed' ? cache.problem(item.index) : null;
          return (
            <div
              key={item.index}
              role="row"
              data-index={item.index}
              data-row={id ?? undefined}
              data-state={state.state}
              aria-rowindex={item.index + 2}
              aria-selected={selected}
              aria-busy={state.state === 'loading' || undefined}
              tabIndex={item.index === active ? 0 : -1}
              // The active row follows the focus, however the focus got there: a click, a key, a screen reader.
              onFocus={() => keys.setActive(item.index)}
              onDoubleClick={() => row && props.onOpen(row)}
              style={{
                gridTemplateColumns: template,
                height: item.size,
                transform: `translateY(${item.start - virtual.options.scrollMargin}px)`,
              }}
              className={cx(
                'absolute top-0 left-0 grid w-full border-b -outline-offset-2',
                selected ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
              )}
            >
              {row && id !== null ? (
                <>
                  <div role="gridcell" aria-colindex={1} className={cx(cell, 'justify-center')}>
                    <Checkbox
                      label={`Select ${id}`}
                      tabIndex={-1}
                      checked={selected}
                      onChange={() => props.onTick(row)}
                    />
                  </div>
                  {columns.map((column, index) => (
                    <div key={column.id} role="gridcell" aria-colindex={index + 2} className={cell}>
                      <Cell column={column} row={row} onOpen={props.onOpen} />
                    </div>
                  ))}
                </>
              ) : problem ? (
                <div
                  role="gridcell"
                  aria-colindex={1}
                  aria-colspan={columns.length + 1}
                  style={{ gridColumn: '1 / -1' }}
                  className={cx(cell, 'gap-3 text-danger')}
                >
                  <span className="truncate">
                    Could not load rows {problem.from.toLocaleString('en-SG')} to{' '}
                    {problem.to.toLocaleString('en-SG')}
                  </span>
                  <Button
                    look="plain"
                    icon={RefreshIcon}
                    tabIndex={-1}
                    title={problem.error}
                    onClick={() => cache.retry(problem.page)}
                  >
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  <div role="gridcell" aria-colindex={1} className={cell}>
                    <span className="sr-only">Loading</span>
                  </div>
                  {columns.map((column, index) => (
                    <div key={column.id} role="gridcell" aria-colindex={index + 2} className={cell}>
                      <Skeleton className={index % 2 ? 'w-2/3' : 'w-1/2'} />
                    </div>
                  ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Cell<T>({ column, row, onOpen }: { column: Column<T>; row: T; onOpen(row: T): void }) {
  const value = column.value(row);
  const text = column.kind === 'time' ? time(value) : value;
  if (column.kind === 'badge') return <Badge tone={column.tone?.(row)}>{text}</Badge>;
  const look = cx('truncate', column.kind === 'code' && 'font-mono', column.kind === 'time' && 'tabular');
  if (column.opens) {
    return (
      <button
        type="button"
        tabIndex={-1}
        title={text}
        onClick={() => onOpen(row)}
        className={cx(
          look,
          'rounded-sm text-left font-medium text-primary underline-offset-2 hover:underline',
        )}
      >
        {text}
      </button>
    );
  }
  return (
    <span title={text} className={look}>
      {text}
    </span>
  );
}
