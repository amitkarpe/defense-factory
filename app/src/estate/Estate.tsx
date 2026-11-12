import { useMemo,useState } from 'react';
import { Refine, useTable } from '@refinedev/core';
import { estateProvider } from './provider.ts';
import { EstateImport } from './Import.tsx';
import { EstateApproval } from './Approval.tsx';
import {LiveSwitch} from './LiveSwitch.tsx';
import {EstateIdentity} from './Identity.tsx';
import { Button, Card, Pill } from '../ui.tsx';
type Row = {id:string;account:string;type:string;name:string;finding:string;revision:number};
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
  const table = useTable<Row>({resource:'resources',pagination:{pageSize:25,mode:'server'},sorters:{initial:[{field:'name',order:'asc'}]},filters:{mode:'server',initial:mode==='LIVE'?[{field:'finding',operator:'eq',value:'Needs fix'}]:[]}});
  const [selected,setSelected] = useState<Record<string,Row>>({});
  const [account,setAccount] = useState(''), [type,setType] = useState(''), [finding,setFinding] = useState(mode==='LIVE'?'Needs fix':'');
  const data = table.tableQuery.data;
  function filter(a:string,t:string,f:string) {
    setAccount(a);setType(t);setFinding(f);setSelected({});
    table.setFilters([{field:'account',operator:'eq',value:a},{field:'type',operator:'eq',value:t},{field:'finding',operator:'eq',value:f}],'replace');
    table.setCurrentPage(1);
  }
  const rows = data?.data ?? [];
  const count = Object.keys(selected).length;
  return <Card className="space-y-5" data-testid="estate">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl font-bold">Your estate</h2><Pill className="bg-warn-bg">{mode==='MOCK'?'MOCK · sample data':'LIVE · lab snapshot'}</Pill></div>
    <p className="text-muted">{mode==='MOCK'?'10 accounts · 10,000 S3 buckets · security groups, IAM and EC2':'Lab account · only owned test buckets can be fixed · other items are not checked'}</p>
    {mode==='MOCK'&&<EstateImport onSelect={rows=>setSelected(Object.fromEntries(rows.map(r=>[r.id,r])))} />}
    <EstateApproval mode={mode} token={token} selection={Object.values(selected)} onDone={()=>{setSelected({});void table.tableQuery.refetch();}} />
    <div className="flex flex-wrap gap-3">
      <label>Account <select aria-label="Estate account" value={account} onChange={e => filter(e.target.value,type,finding)}><option value="">All accounts</option>{(mode==='LIVE'?['Lab account']:Array.from({length:10},(_,i) => `Account ${String(i+1).padStart(2,'0')}`)).map(a => <option key={a}>{a}</option>)}</select></label>
      <label>Type <select aria-label="Estate type" value={type} onChange={e => filter(account,e.target.value,finding)}><option value="">All types</option>{['S3','SG','IAM','EC2'].map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Finding <select aria-label="Estate finding" value={finding} onChange={e => filter(account,type,e.target.value)}><option value="">All findings</option><option>Needs fix</option>{mode==='MOCK'?<option>Compliant</option>:<><option>Versioning on</option><option>Read only · not checked</option></>}</select></label>
    </div>
    {table.tableQuery.isError && <p role="alert">Estate server unavailable. Start the local Estate server and retry. <Button onClick={() => void table.tableQuery.refetch()}>Retry</Button></p>}
    <div aria-live="polite">{table.tableQuery.isFetching ? 'Loading estate…' : `${Number(data?.total ?? 0).toLocaleString('en-SG')} items`} · {count} selected</div>
    <div className="max-h-[28rem] overflow-auto"><table className="w-full text-left"><thead><tr>
      <th><input type="checkbox" aria-label="Select estate page" checked={rows.length > 0 && rows.every(r => selected[r.id])} onChange={e => { const next={...selected}; for(const r of rows) {if(e.target.checked) next[r.id]=r;else delete next[r.id];}setSelected(next);}} /></th>
      {['name','account','type','finding'].map(field => <th key={field}><button className="p-2 capitalize" onClick={() => table.setSorters([{field,order:table.sorters[0]?.field === field && table.sorters[0].order === 'asc' ? 'desc':'asc'}])}>{field} ↕</button></th>)}
    </tr></thead><tbody>{rows.map(r => <tr key={r.id} className="border-t border-line"><td className="p-2"><input type="checkbox" aria-label={`Select ${r.name}`} checked={!!selected[r.id]} onChange={e => {const next={...selected};if(e.target.checked)next[r.id]=r;else delete next[r.id];setSelected(next);}} /></td><td className="p-2">{r.name}</td><td>{r.account}</td><td>{r.type}</td><td>{r.finding === 'Compliant' ? '✓ ' : '⚠ '}{r.finding}</td></tr>)}</tbody></table></div>
    <div className="flex items-center gap-4"><Button disabled={table.currentPage === 1} onClick={() => table.setCurrentPage(table.currentPage-1)}>Previous</Button><span>Page {table.currentPage} of {Math.max(1,table.pageCount)}</span><Button disabled={table.currentPage >= table.pageCount || !data} onClick={() => table.setCurrentPage(table.currentPage+1)}>Next</Button><Button disabled={!count} onClick={() => setSelected({})}>Clear selection</Button></div>
  </Card>;
}
