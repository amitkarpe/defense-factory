import { useMemo,useState } from 'react';
import { Refine, useCustom, useTable } from '@refinedev/core';
import { estateProvider } from './provider.ts';
import {EstateImport} from './Import.tsx';
import {EstateApproval} from './Approval.tsx';
import {LiveSwitch} from './LiveSwitch.tsx';
import {EstateIdentity} from './Identity.tsx';
import { Select } from './controls.tsx';
import { Button, Card, Check, Pill, cn } from '../ui.tsx';

type Row = { id: string; account: string; type: string; name: string; finding: string; revision: number };
type Facets = { mode: string; total: number; facets: Record<'account' | 'type' | 'finding', string[]> };
const COLUMNS = ['name', 'account', 'type', 'finding'] as const;
const PAGE = 25;
const number = (n: number) => n.toLocaleString('en-SG');

export function Estate({showSignIn=true}:{showSignIn?:boolean}) {
  const [mode,setMode]=useState('MOCK'),[token,setToken]=useState(''),[at,setAt]=useState('');
  const provider=useMemo(()=>estateProvider(mode,token),[mode,token]);
  return <div className="space-y-3">
    {mode==='MOCK'?<LiveSwitch onLive={(t,when)=>{setToken(t);setAt(when);setMode('LIVE');}}/>:<div className="flex flex-wrap items-center gap-3"><strong>LIVE · lab snapshot · {new Date(at).toLocaleString('en-SG',{timeZone:'Asia/Singapore'})} SGT</strong><Button onClick={()=>{setMode('MOCK');setToken('');}}>Back to mock</Button></div>}
    {mode==='LIVE'&&showSignIn&&<EstateIdentity/>}
    <Refine key={mode} dataProvider={provider} resources={[{name:'resources'}]} options={{disableTelemetry:true}}><EstateTable mode={mode} token={token}/></Refine>
  </div>;
}

function EstateTable({mode,token}:{mode:string;token:string}) {
  // The server pages, filters and sorts; the page only asks. A dead server shows after one retry, not three.
  const table = useTable<Row>({
    resource: 'resources',
    pagination: { pageSize: PAGE, mode: 'server' },
    sorters: { initial: [{ field: 'name', order: 'asc' }] },
    filters: { mode: 'server',initial:mode==='LIVE'?[{field:'finding',operator:'eq',value:'Needs fix'}]:[] },
    queryOptions: { retry: 1 },
  });
  // The filter lists come from the data, so a new type or account needs no page change.
  const { query: facetsQuery, result: meta } = useCustom<Facets>({ url: '/facets?mode='+mode, method: 'get', queryOptions: { retry: 1 } });
  const facets = meta?.data?.facets ? meta.data : undefined; // `result` is `{ data: {} }` until the facets arrive

  const [filter, setFilter] = useState({ account: '', type: '', finding: mode==='LIVE'?'Needs fix':'' });
  const [selected, setSelected] = useState<Record<string, Row>>({});
  const rows = table.tableQuery.data?.data ?? [];
  const total = table.tableQuery.data?.total ?? 0;
  const count = Object.keys(selected).length;
  const first = total === 0 ? 0 : (table.currentPage - 1) * PAGE + 1;
  const sort = table.sorters[0];

  function applyFilter(next: typeof filter) {
    setFilter(next);
    setSelected({});
    table.setFilters(Object.entries(next).map(([field, value]) => ({ field, operator: 'eq' as const, value })), 'replace');
    table.setCurrentPage(1);
  }
  // One functional update, so ticking a whole page keeps all of its rows.
  function pick(picked: Row[], on: boolean) {
    setSelected(prev => {
      const next = { ...prev };
      for (const r of picked) if (on) next[r.id] = r; else delete next[r.id];
      return next;
    });
  }
  const pageSelected = rows.length > 0 && rows.every(r => selected[r.id]);

  return (
    <Card className="space-y-5" data-testid="estate">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">Your estate</h2>
        <Pill className={mode === 'MOCK' ? 'bg-warn-bg text-warn' : 'bg-crit-bg text-crit'}>
          {mode === 'MOCK' ? 'MOCK · sample data' : 'LIVE · lab snapshot'}
        </Pill>
      </div>
      {facets && (
        <p className="text-muted">
          {facets.facets.account.length} accounts · {number(facets.total)} resources · {facets.facets.type.join(', ')}
        </p>
      )}

      {mode==='MOCK'?<EstateImport onSelect={rows=>setSelected(Object.fromEntries(rows.map(r=>[r.id,r])))}/>:<p className="text-muted">Only this worker's test buckets can be fixed. Other items are not checked.</p>}
      <EstateApproval mode={mode} token={token} selection={Object.values(selected)} onDone={()=>{setSelected({});table.setCurrentPage(1);void table.tableQuery.refetch();}}/>
      <div className="flex flex-wrap items-center gap-3">
        <Select label="Account" allLabel="All accounts" options={facets?.facets.account ?? []} value={filter.account}
          onChange={e => applyFilter({ ...filter, account: e.target.value })} />
        <Select label="Type" allLabel="All types" options={facets?.facets.type ?? []} value={filter.type}
          onChange={e => applyFilter({ ...filter, type: e.target.value })} />
        <Select label="Finding" allLabel="All findings" options={[...new Set([...(filter.finding?[filter.finding]:[]),...(facets?.facets.finding??[])])]} value={filter.finding}
          onChange={e => applyFilter({ ...filter, finding: e.target.value })} />
        {(filter.account || filter.type || filter.finding) &&
          <Button variant="quiet" size="sm" onClick={() => applyFilter({ account: '', type: '', finding: '' })}>Clear filters</Button>}
      </div>

      {(table.tableQuery.isError||facetsQuery.isError) && (
        <p role="alert" className="rounded-2xl bg-crit-bg p-4 text-crit">
          Estate server unavailable. Start the local Estate server and retry.{' '}
          <Button size="sm" onClick={() => {void table.tableQuery.refetch();void facetsQuery.refetch();}}>Retry</Button>
        </p>
      )}

      <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-3">
        <span>{table.tableQuery.isFetching ? 'Loading estate…' : `${number(first)}–${number(first + rows.length - (rows.length ? 1 : 0))} of ${number(total)} items`}</span>
        <span className={cn('flex items-center gap-3', count ? 'font-bold' : 'text-muted')}>
          {count} selected
          <Button variant="quiet" size="sm" disabled={!count} onClick={() => setSelected({})}>Clear selection</Button>
        </span>
      </div>

      <fieldset disabled={table.tableQuery.isFetching} aria-busy={table.tableQuery.isFetching} className="m-0 min-w-0 border-0 p-0 disabled:opacity-60"><div className="max-h-[28rem] overflow-auto rounded-2xl border border-line">
        <table className="w-full min-w-[34rem] text-left">
          <thead className="sticky top-0 bg-surface-2">
            <tr>
              <th className="w-12 p-2">
                <Check label="Select estate page" checked={pageSelected}
                  onChange={on => pick(rows, on)} />
              </th>
              {COLUMNS.map(field => (
                <th key={field} aria-sort={sort?.field === field ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button className="p-2 font-bold capitalize hover:underline"
                    onClick={() => table.setSorters([{ field, order: sort?.field === field && sort.order === 'asc' ? 'desc' : 'asc' }])}>
                    {field} {sort?.field === field ? (sort.order === 'asc' ? '↑' : '↓') : '↕'}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className={cn('border-t border-line hover:bg-surface-2', selected[r.id] && 'bg-brand-soft')}>
                <td className="p-2"><Check label={`Select ${r.name}`} checked={!!selected[r.id]} onChange={on => pick([r], on)} /></td>
                <td className="p-2 font-mono text-sm">{r.name}</td>
                <td className="p-2">{r.account}</td>
                <td className="p-2">{r.type}</td>
                <td className="p-2">
                  <Pill className={r.finding === 'Compliant' ? 'bg-ok-bg text-ok' : 'bg-warn-bg text-warn'}>
                    {r.finding === 'Compliant' ? '✓' : '⚠'} {r.finding}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div></fieldset>

      <div className="flex items-center gap-4">
        <Button disabled={table.currentPage === 1} onClick={() => table.setCurrentPage(table.currentPage - 1)}>Previous</Button>
        <span>Page {table.currentPage} of {Math.max(1, table.pageCount)}</span>
        <Button disabled={table.currentPage >= table.pageCount || !table.tableQuery.data}
          onClick={() => table.setCurrentPage(table.currentPage + 1)}>Next</Button>
      </div>
    </Card>
  );
}
