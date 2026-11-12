// Screen 2: the ops grid. 12,000 findings, server-side filters and sort, saved views, selection and one bulk action.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCan, useCreate, useCustom, useDelete, useList } from '@refinedev/core';
import { keepPreviousData } from '@tanstack/react-query';
import { BookmarkPlus, Columns3, Rows3, Rows4, Search, SearchX, ShieldCheck, Wrench, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { PageHeader } from '@/kernel/Shell.tsx';
import { FacetFilter, type FacetOption } from '@/kernel/grid/FacetFilter.tsx';
import { PAGE, VirtualGrid } from '@/kernel/grid/VirtualGrid.tsx';
import { count, none, toggle, type Selection } from '@/kernel/grid/selection.ts';
import { useGridQuery } from '@/kernel/grid/useGridQuery.ts';
import { toFilters } from '@/kernel/providers.ts';
import { cap, num } from '@/kernel/format.ts';
import { useSession } from '@/kernel/session.tsx';
import { findingColumns, HIDEABLE } from './columns.tsx';
import { RequestDialog } from './RequestDialog.tsx';
import { SEVERITIES, STATUSES, STATUS_LABEL, type FindingRow } from './parts.tsx';

type Facets = Record<'module' | 'severity' | 'status' | 'account' | 'type' | 'owner' | 'rule', { value: string; count: number }[]>;
interface View { id: string; name: string; owner: string | null; builtin: number; state: string }
const DEFAULT_SORT = { field: 'due', order: 'asc' as const };
const DUE: FacetOption[] = [{ value: 'overdue', label: 'Overdue' }, { value: '7d', label: 'Due in 7 days' }];

export function FindingsPage() {
  const { meta } = useSession();
  const navigate = useNavigate();
  const grid = useGridQuery(DEFAULT_SORT);
  const filters = useMemo(() => toFilters(grid.filters), [grid.filters]);
  const [selection, setSelection] = useState<Selection<FindingRow>>(none);
  const [dialog, setDialog] = useState(false);
  const [compact, setCompact] = useState(() => { try { return localStorage.getItem('df.density') !== 'comfortable'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('df.density', compact ? 'compact' : 'comfortable'); } catch { /* kept until reload */ } }, [compact]);

  // The same first page the grid asks for (one request, shared), and the size of the whole estate.
  const first = useList<FindingRow>({ resource: 'findings', filters, sorters: [grid.sort], pagination: { currentPage: 1, pageSize: PAGE }, queryOptions: { placeholderData: keepPreviousData, retry: 1 }, errorNotification: false });
  const everything = useList<FindingRow>({ resource: 'findings', pagination: { currentPage: 1, pageSize: 1 } });
  const total = first.result.total ?? 0;
  const query = new URLSearchParams(grid.filters).toString();
  const facets = useCustom<Facets>({ url: `/findings/facets?${query}`, method: 'get', queryOptions: { placeholderData: keepPreviousData, retry: 1 } }).result.data as Partial<Facets> | undefined;
  const views = useList<View>({ resource: 'views', pagination: { mode: 'off' } });

  // A new filter is a new question: the old selection does not carry over.
  useEffect(() => { setSelection(none()); }, [query]);

  const values = (key: string) => (grid.filters[key] ?? '').split(',').filter(Boolean);
  const change = (key: string) => (next: string[]) => grid.set({ [key]: next.join(',') });
  const counted = (key: keyof Facets, order?: string[], label?: (v: string) => string): FacetOption[] => {
    const have = new Map((facets?.[key] ?? []).map(f => [f.value, f.count]));
    return (order ?? [...have.keys()].sort()).map(value => ({ value, label: label?.(value), count: have.get(value) ?? 0 }));
  };
  const hasFilters = Object.keys(grid.filters).length > 0;

  const columns = useMemo(() => findingColumns(meta.now).filter(c => !grid.hidden.has(c.id)), [meta.now, grid.hidden]);
  const selected = count(selection, total);
  const canRequest = useCan({ resource: 'requests', action: 'create' }).data;

  return (
    <div className="flex h-full flex-col gap-3 p-5">
      <PageHeader title="Findings" subtitle={<><span data-testid="grid-total" className="tabular font-semibold text-foreground">{num(total)} of {num(everything.result.total ?? 0)}</span> findings{first.query.isFetching ? ' · loading…' : ''}</>}>
        <Tooltip><TooltipTrigger asChild>
          <Button variant="outline" size="icon" aria-label={compact ? 'Use larger rows' : 'Use compact rows'} onClick={() => setCompact(c => !c)}>{compact ? <Rows4 /> : <Rows3 />}</Button>
        </TooltipTrigger><TooltipContent>{compact ? 'Compact rows. Click for larger rows.' : 'Larger rows. Click for compact rows.'}</TooltipContent></Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline"><Columns3 />Columns</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Show columns</DropdownMenuLabel><DropdownMenuSeparator />
            {HIDEABLE.map(id => (
              <DropdownMenuCheckboxItem key={id} checked={!grid.hidden.has(id)} onSelect={e => e.preventDefault()}
                onCheckedChange={on => grid.set({ hide: [...(on ? [...grid.hidden].filter(h => h !== id) : [...grid.hidden, id])].join(',') }, true)}>
                {cap(id.replace('_', ' '))}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <Views views={views.result.data} active={grid.view} state={grid.state} onOpen={v => navigate(`/findings?${v.state}&view=${v.id}`)} onSaved={id => grid.set({ view: id }, true)} />

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={grid.filters.q ?? ''} onChange={q => grid.set({ q })} />
        <FacetFilter label="Severity" testid="filter-severity" options={counted('severity', SEVERITIES, cap)} selected={values('severity')} onChange={change('severity')} />
        <FacetFilter label="Status" testid="filter-status" options={counted('status', STATUSES, v => STATUS_LABEL[v as keyof typeof STATUS_LABEL])} selected={values('status')} onChange={change('status')} />
        <FacetFilter label="Module" testid="filter-module" options={counted('module', meta.modules.map(m => m.id), cap)} selected={values('module')} onChange={change('module')} />
        <FacetFilter label="Account" testid="filter-account" search options={counted('account')} selected={values('account')} onChange={change('account')} />
        <FacetFilter label="Type" testid="filter-type" options={counted('type')} selected={values('type')} onChange={change('type')} />
        <FacetFilter label="Due" testid="filter-due" single options={DUE} selected={values('due')} onChange={change('due')} />
        {hasFilters && <Button variant="ghost" size="sm" className="h-8" onClick={grid.clear}><X />Clear all</Button>}
      </div>

      {selected > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-accent px-3 py-2 text-accent-foreground">
          <span className="font-semibold">{selection.all ? `All ${num(selected)} that match are selected` : `${num(selected)} selected`}</span>
          <Tooltip>
            <TooltipTrigger asChild><span>
              <Button data-testid="bulk-request" size="sm" disabled={!canRequest?.can} onClick={() => setDialog(true)}><Wrench />Request fix</Button>
            </span></TooltipTrigger>
            {!canRequest?.can && <TooltipContent>{canRequest?.reason}</TooltipContent>}
          </Tooltip>
          <Button variant="ghost" size="sm" onClick={() => setSelection(none())}>Clear selection</Button>
          {!canRequest?.can && <span className="text-sm opacity-80">{canRequest?.reason}</span>}
        </div>
      )}

      <VirtualGrid<FindingRow> resource="findings" label="Findings" filters={filters} sort={grid.sort} onSort={s => grid.set({ sort: s.field, order: s.order }, true)}
        columns={columns} rowHeight={compact ? 36 : 48} selection={selection}
        onToggle={row => setSelection(s => toggle(s, row))}
        onToggleAll={() => setSelection(s => (s.all || s.rows.size ? none() : { all: true, except: new Map() }))}
        onOpen={row => navigate(`/findings/${row.id}`)}
        empty={hasFilters ? (
          <div className="space-y-3"><SearchX className="mx-auto size-10 text-muted-foreground" /><p className="text-lg font-semibold">No finding matches these filters</p><p className="text-muted-foreground">Remove a filter, or clear them all.</p><Button onClick={grid.clear}>Clear filters</Button></div>
        ) : (
          <div className="space-y-2"><ShieldCheck className="mx-auto size-10 text-ok" /><p className="text-lg font-semibold">No findings yet</p><p className="text-muted-foreground">When a check finds something, it shows here.</p></div>
        )} />

      <RequestDialog open={dialog} onOpenChange={setDialog} selection={selection} filters={grid.filters} onDone={() => setSelection(none())} />
    </div>
  );
}

/** Search waits a moment after the last key, then becomes part of the URL. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => { if (text === value) return; const timer = setTimeout(() => onChange(text), 250); return () => clearTimeout(timer); }, [text, value, onChange]);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input data-testid="grid-search" aria-label="Search findings" placeholder="Search title, resource or number" value={text} onChange={e => setText(e.target.value)} className="h-8 w-72 pl-8" />
    </div>
  );
}

function Views({ views, active, state, onOpen, onSaved }: { views: View[]; active?: string; state: string; onOpen: (view: View) => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  const create = useCreate<View>();
  const remove = useDelete();
  const canSave = useCan({ resource: 'views', action: 'save' }).data?.can;
  const save = () => create.mutate({ resource: 'views', values: { name, state }, successNotification: () => ({ type: 'success', message: `View "${name}" saved` }), errorNotification: e => ({ type: 'error', message: e?.message ?? 'The view was not saved' }) },
    { onSuccess: data => { setOpen(false); setName(''); onSaved(data.data.id); } });
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Saved views">
      {views.map(v => (
        <span key={v.id} className={cn('inline-flex items-center rounded-full border text-sm', active === v.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}>
          <button role="tab" aria-selected={active === v.id} data-testid={`view-${v.id}`} className={cn('py-1 pl-3 font-medium', v.builtin ? 'pr-3' : 'pr-1')} onClick={() => onOpen(v)}>{v.name}</button>
          {!v.builtin && <button aria-label={`Delete view ${v.name}`} className="mr-1 rounded-full p-0.5 opacity-60 hover:bg-foreground/10 hover:opacity-100"
            onClick={() => remove.mutate({ resource: 'views', id: v.id, successNotification: () => ({ type: 'success', message: `View "${v.name}" deleted` }) })}><X className="size-3.5" /></button>}
        </span>
      ))}
      {canSave && !active && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild><Button variant="ghost" size="sm" data-testid="view-save" className="rounded-full"><BookmarkPlus />Save view</Button></PopoverTrigger>
          <PopoverContent align="start" className="w-72 space-y-2">
            <p className="text-sm font-medium">Save these filters, the sort and the columns</p>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name.trim()) save(); }}>
              <Input autoFocus aria-label="View name" data-testid="view-name" placeholder="Name of the view" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
              <Button type="submit" data-testid="view-save-confirm" disabled={!name.trim() || create.mutation.isPending}>Save</Button>
            </form>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
