// Screen 2: the findings grid. 12,000 rows with no page buttons; filters, saved views, selection and one bulk action.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCustom, useList } from '@refinedev/core';
import { Button, cn } from '../ui.tsx';
import { api, cap, day, num, plural, post, toFilters, type Finding } from './api.ts';
import { useConsole } from './Console.tsx';
import { PAGE, VirtualGrid, count, none, toggle, type Column, type Selection } from './Grid.tsx';
import { DueText, FacetMenu, Field, Menu, MenuItem, Modal, SEVERITIES, STATUSES, STATUS_LABEL, SeverityBadge, StatusText, type FacetOption } from './parts.tsx';
import { go, useRoute } from './route.ts';

type Facets = Record<'module' | 'severity' | 'status' | 'account' | 'type', { value: string; count: number }[]>;
interface View { id: string; name: string; owner: string | null; builtin: number; state: string }
const DUE: FacetOption[] = [{ value: 'overdue', label: 'Overdue' }, { value: '7d', label: 'Due in 7 days' }];
const PAGE_KEYS = new Set(['view', 'hide', 'sort', 'order', 'tab']); // about the page, not the data
const MAX_ITEMS = 500;
const keep = <T,>(previous: T) => previous;

const COLUMNS = (now: string): Column<Finding>[] => [
  { id: 'severity', header: 'Severity', width: '6.5rem', sort: 'severity', cell: r => <SeverityBadge severity={r.severity} /> },
  { id: 'title', header: 'Finding', width: 'minmax(13rem, 2.4fr)', sort: 'title', cell: r => <span className="font-bold" title={`${r.title} · ${r.id}`}>{r.title}</span> },
  { id: 'resource', header: 'Resource', width: 'minmax(9rem, 1.4fr)', sort: 'resource', cell: r => <span className="font-mono text-xs" title={r.resource}>{r.resource}</span> },
  { id: 'type', header: 'Type', width: '4.25rem', sort: 'type', cell: r => r.type },
  { id: 'account', header: 'Account', width: 'minmax(7rem, 0.9fr)', sort: 'account', cell: r => r.account },
  { id: 'module', header: 'Module', width: '6.5rem', sort: 'module', cell: r => cap(r.module) },
  { id: 'status', header: 'Status', width: '6.5rem', sort: 'status', cell: r => <StatusText status={r.status} /> },
  { id: 'due', header: 'Due', width: '7rem', sort: 'due', cell: r => <DueText row={r} now={now} /> },
  { id: 'first_seen', header: 'First seen', width: '5.5rem', sort: 'first_seen', cell: r => <span className="text-muted">{day(r.first_seen)}</span> },
];
const HIDEABLE = ['severity', 'resource', 'type', 'account', 'module', 'status', 'due', 'first_seen'];

export function Findings() {
  const { meta, can, say, refresh } = useConsole();
  const route = useRoute();
  // The grid's state is the address: the same text is the API query and a saved view.
  const all = useMemo(() => Object.fromEntries(route.query), [route.query]);
  const query = useMemo(() => Object.fromEntries(Object.entries(all).filter(([k]) => !PAGE_KEYS.has(k))), [all]);
  const sort = useMemo(() => ({ field: all.sort ?? 'due', order: (all.order === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc' }), [all.sort, all.order]);
  const hidden = useMemo(() => new Set((all.hide ?? '').split(',').filter(Boolean)), [all.hide]);
  const set = useCallback((changes: Record<string, string>, keepView = false) => {
    const next = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    if (!keepView) next.delete('view');
    go(`/findings?${next}`, true);
  }, []);
  const clear = () => { const next = new URLSearchParams(); for (const k of ['sort', 'order', 'hide']) if (all[k]) next.set(k, all[k]); go(`/findings?${next}`, true); };
  const filters = useMemo(() => toFilters(query), [query]);
  const text = new URLSearchParams(query).toString();

  const [selection, setSelection] = useState<Selection<Finding>>(none);
  const [dialog, setDialog] = useState(false);
  const [compact, setCompact] = useState(true);
  useEffect(() => { setSelection(none()); }, [text]); // a new filter is a new question
  const first = useList<Finding>({ resource: 'findings', filters, sorters: [sort], pagination: { currentPage: 1, pageSize: PAGE }, queryOptions: { placeholderData: keep, retry: 1 }, errorNotification: false });
  const everything = useList<Finding>({ resource: 'findings', pagination: { currentPage: 1, pageSize: 1 }, errorNotification: false });
  const facets = useCustom<Facets>({ url: `/findings/facets?${text}`, method: 'get', queryOptions: { placeholderData: keep, retry: 1 }, errorNotification: false }).result.data as Partial<Facets> | undefined;
  const views = useList<View>({ resource: 'views', pagination: { mode: 'off' }, errorNotification: false });
  const total = first.result.total ?? 0, selected = count(selection, total), hasFilters = Object.keys(query).length > 0;
  const values = (key: string) => (query[key] ?? '').split(',').filter(Boolean);
  const change = (key: string) => (next: string[]) => set({ [key]: next.join(',') });
  const counted = (key: keyof Facets, order?: string[], label?: (v: string) => string): FacetOption[] => {
    const have = new Map((facets?.[key] ?? []).map(f => [f.value, f.count]));
    return (order ?? [...have.keys()].sort()).map(value => ({ value, label: label?.(value), count: have.get(value) ?? 0 }));
  };
  const columns = useMemo(() => COLUMNS(meta!.now).filter(c => !hidden.has(c.id)), [meta, hidden]);

  return (
    <div className="flex h-[calc(100vh-13.5rem)] min-h-[26rem] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg"><span data-testid="grid-total" className="tabular font-bold">{num(total)} of {num(everything.result.total ?? 0)}</span> findings{first.query.isFetching ? ' · loading…' : ''}</p>
        <div className="flex items-center gap-2">
          <Button size="sm" aria-label={compact ? 'Use larger rows' : 'Use compact rows'} onClick={() => setCompact(c => !c)}>{compact ? '☰ Compact' : '☷ Comfortable'}</Button>
          <Menu label="▥ Columns" align="right">
            {HIDEABLE.map(id => <MenuItem key={id} role="menuitemcheckbox" aria-checked={!hidden.has(id)} onClick={() => set({ hide: (hidden.has(id) ? [...hidden].filter(h => h !== id) : [...hidden, id]).join(',') }, true)}>
              <span className={cn('grid size-5 place-items-center rounded-md border-2 text-xs', hidden.has(id) ? 'border-line' : 'border-go bg-go text-on-go')}>{!hidden.has(id) && '✓'}</span>{cap(id.replace('_', ' '))}</MenuItem>)}
          </Menu>
        </div>
      </div>

      <Views views={views.result.data ?? []} active={all.view} state={(() => { const p = new URLSearchParams(route.query); p.delete('view'); p.sort(); return p.toString(); })()} canSave={can('views.save')}
        onSaved={id => { refresh(); set({ view: id }, true); }} onDeleted={refresh} say={say} />

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={query.q ?? ''} onChange={q => set({ q })} />
        <FacetMenu label="Severity" testid="filter-severity" options={counted('severity', SEVERITIES, cap)} selected={values('severity')} onChange={change('severity')} />
        <FacetMenu label="Status" testid="filter-status" options={counted('status', STATUSES, v => STATUS_LABEL[v as keyof typeof STATUS_LABEL])} selected={values('status')} onChange={change('status')} />
        <FacetMenu label="Module" testid="filter-module" options={counted('module', meta!.modules.map(m => m.id), cap)} selected={values('module')} onChange={change('module')} />
        <FacetMenu label="Account" testid="filter-account" options={counted('account')} selected={values('account')} onChange={change('account')} />
        <FacetMenu label="Type" testid="filter-type" options={counted('type')} selected={values('type')} onChange={change('type')} />
        <FacetMenu label="Due" testid="filter-due" single options={DUE} selected={values('due')} onChange={change('due')} />
        {hasFilters && <Button variant="quiet" size="sm" onClick={clear}>✕ Clear all</Button>}
      </div>

      {selected > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-brand bg-brand-soft px-4 py-2">
          <span className="font-bold">{selection.all ? `All ${num(selected)} that match are selected` : `${num(selected)} selected`}</span>
          <Button variant="go" size="sm" data-testid="bulk-request" disabled={!can('requests.create')} onClick={() => setDialog(true)}>🔧 Request fix</Button>
          <Button variant="quiet" size="sm" onClick={() => setSelection(none())}>Clear selection</Button>
          {!can('requests.create') && <span className="text-sm">Only an ops engineer can request a fix.</span>}
        </div>
      )}

      <VirtualGrid<Finding> resource="findings" label="Findings" filters={filters} sort={sort} onSort={s => set({ sort: s.field, order: s.order }, true)} columns={columns} rowHeight={compact ? 40 : 52}
        selection={selection} onToggle={row => setSelection(s => toggle(s, row))} onToggleAll={() => setSelection(s => (s.all || s.rows.size ? none() : { all: true, except: new Map() }))}
        onOpen={row => go(`/findings/${row.id}`)}
        empty={hasFilters ? <div className="space-y-3"><p className="text-4xl">🔍</p><p className="text-lg font-bold">No finding matches these filters</p><p className="text-muted">Remove a filter, or clear them all.</p><Button variant="go" onClick={clear}>Clear filters</Button></div>
          : <div className="space-y-2"><p className="text-4xl">🛡️</p><p className="text-lg font-bold">No findings yet</p><p className="text-muted">When a check finds something, it shows here.</p></div>} />

      <RequestDialog open={dialog} onClose={() => setDialog(false)} selection={selection} query={query} onDone={() => { setSelection(none()); refresh(); }} />
    </div>
  );
}

/** Search waits a moment after the last key, then becomes part of the address. */
function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => { if (text === value) return; const timer = setTimeout(() => onChange(text), 250); return () => clearTimeout(timer); }, [text, value, onChange]);
  return <input data-testid="grid-search" aria-label="Search findings" placeholder="🔎 Search title, resource or number" value={text} onChange={e => setText(e.target.value)} className="w-72 rounded-full border-2 border-line bg-surface px-4 py-1.5 text-sm" />;
}

function Views({ views, active, state, canSave, onSaved, onDeleted, say }: { views: View[]; active?: string; state: string; canSave: boolean; onSaved: (id: string) => void; onDeleted: () => void; say: (text: string, bad?: boolean) => void }) {
  const [name, setName] = useState('');
  const save = async () => { try { const v = await post<View>('/views', { name, state }); setName(''); say(`View "${v.name}" saved`); onSaved(v.id); } catch (e) { say((e as Error).message, true); } };
  return (
    <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Saved views">
      {views.map(v => (
        <span key={v.id} className={cn('inline-flex items-center rounded-full border-2 text-sm font-bold', active === v.id ? 'border-go bg-go text-on-go' : 'border-line bg-surface hover:bg-surface-2')}>
          <button role="tab" aria-selected={active === v.id} data-testid={`view-${v.id}`} className={cn('py-1 pl-3.5', v.builtin ? 'pr-3.5' : 'pr-1')} onClick={() => go(`/findings?${v.state}&view=${v.id}`)}>{v.name}</button>
          {!v.builtin && <button aria-label={`Delete view ${v.name}`} className="mr-2 opacity-70 hover:opacity-100" onClick={() => void api(`/views/${v.id}`, { method: 'DELETE' }).then(() => { say(`View "${v.name}" deleted`); onDeleted(); }, e => say(e.message, true))}>✕</button>}
        </span>
      ))}
      {canSave && !active && (
        <Menu label="🔖 Save view" testid="view-save" className="border-dashed">
          <form className="space-y-2 p-2" onSubmit={e => { e.preventDefault(); if (name.trim()) void save(); }}>
            <p className="text-sm font-bold">Save these filters, the sort and the columns</p>
            <input aria-label="View name" data-testid="view-name" placeholder="Name of the view" maxLength={40} value={name} onChange={e => setName(e.target.value)} className="w-full rounded-full border-2 border-line bg-surface px-3 py-1.5 text-sm" />
            <Button type="submit" variant="go" size="sm" data-testid="view-save-confirm" disabled={!name.trim()}>Save</Button>
          </form>
        </Menu>
      )}
    </div>
  );
}

/** "Request fix" for a selection. It only asks: nothing changes until another person, a manager, approves. */
function RequestDialog({ open, onClose, selection, query, onDone }: { open: boolean; onClose: () => void; selection: Selection<Finding>; query: Record<string, string>; onDone: () => void }) {
  const { say } = useConsole();
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false);
  // "All that match": ask the server how many of them are open. Only open findings can be requested.
  const openMatching = useList<Finding>({ resource: 'findings', filters: toFilters({ ...query, status: 'open' }), pagination: { currentPage: 1, pageSize: 1 }, queryOptions: { enabled: open && selection.all }, errorNotification: false });
  const picked = selection.all ? [] : [...selection.rows.values()], openPicked = picked.filter(r => r.status === 'open');
  const n = selection.all ? Math.max(0, (openMatching.result.total ?? 0) - [...selection.except.values()].filter(r => r.status === 'open').length) : openPicked.length;
  const skipped = selection.all ? 0 : picked.length - openPicked.length, tooMany = n > MAX_ITEMS;
  const submit = async () => {
    setBusy(true);
    try {
      const made = await post<{ id: string; count: number }>('/requests', selection.all ? { reason, filter: query, except: [...selection.except.keys()] } : { reason, ids: openPicked.map(r => ({ id: r.id, revision: r.revision })) });
      say(`${made.id} waits for a manager · ${plural(made.count, 'finding')} · nothing changes until it is approved`); setReason(''); onClose(); onDone();
    } catch (e) { say(`The request was refused. ${(e as Error).message}`, true); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Request a fix">
      <h2 className="text-xl font-bold">Request a fix for {plural(n, 'finding')}</h2>
      <p className="text-muted">A manager approves before anything changes. This is sample data: the fix changes sample rows only.</p>
      {tooMany && <p role="alert" className="rounded-2xl bg-warn-bg p-3 text-warn">⚠️ One request holds up to {num(MAX_ITEMS)} findings. Narrow the filter, or select fewer.</p>}
      {n === 0 && !openMatching.query.isFetching && <p role="alert" className="rounded-2xl bg-surface-2 p-3">No open finding is in this selection. Only open findings can be requested.</p>}
      {skipped > 0 && <p className="text-sm text-muted">{plural(skipped, 'selected finding')} {skipped === 1 ? 'is' : 'are'} not open and will be left out.</p>}
      {openPicked.length > 0 && <ul className="space-y-1 rounded-2xl bg-surface-2 p-3 text-sm">
        {openPicked.slice(0, 3).map(r => <li key={r.id} className="truncate"><b>{r.title}</b> <span className="font-mono text-xs text-muted">{r.resource}</span></li>)}
        {openPicked.length > 3 && <li className="text-muted">and {num(openPicked.length - 3)} more</li>}</ul>}
      <label className="block space-y-1 font-bold">Why is this fix needed?
        <Field data-testid="request-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="The approver reads this first." rows={3} maxLength={500} autoFocus /></label>
      <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button>
        <Button variant="go" data-testid="request-submit" disabled={n === 0 || tooMany || reason.trim().length < 3 || busy} onClick={() => void submit()}>{busy ? 'Sending…' : `Request fix for ${num(n)}`}</Button></div>
    </Modal>
  );
}
