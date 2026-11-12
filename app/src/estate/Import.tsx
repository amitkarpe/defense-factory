import {useState} from 'react';
import {estateRequest} from './provider.ts';
import {Button} from '../ui.tsx';
type Mapping={account:number;type:number;name:number};
export type ImportResult={known:number;new:number;gone:number;duplicates:number;scope:string;proposals:{id:string;revision:number;name:string;account:string;type:string;finding:string}[]};
export function EstateImport({onSelect}:{onSelect:(rows:ImportResult['proposals'])=>void}) {
  const [csv,setCsv]=useState(''),[columns,setColumns]=useState<string[]>([]),[mapping,setMapping]=useState<Mapping>({account:-1,type:-1,name:-1});
  const [result,setResult]=useState<ImportResult|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function request(text:string,map?:Mapping) {
    setBusy(true);setError('');
    try {
      const data=await estateRequest('/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csv:text,...(map?{mapping:map}:{})})});
      if(map)setResult(data);else{setColumns(data.columns);setMapping(data.mapping);}
    }catch(e){setError(e instanceof Error?e.message:'CSV could not be read');}finally{setBusy(false);}
  }
  return <details className="rounded-xl border border-line p-4"><summary className="cursor-pointer font-bold">📄 Import a CSV</summary><div className="space-y-3 pt-3">
    <p className="text-muted">Map three columns. Compare first; nothing is deleted.</p>
    <label>CSV file <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{setColumns([]);setResult(null);setError('');const file=e.target.files?.[0];e.currentTarget.value='';if(!file)return;if(file.size>1024*1024){setError('Use a CSV under 1 MB');return;}const text=await file.text();setCsv(text);await request(text);}} /></label>
    {columns.length>0&&<div className="flex flex-wrap gap-3">{(['account','type','name'] as const).map(field=><label key={field}>{field} <select aria-label={`CSV ${field} column`} disabled={busy} value={mapping[field]} onChange={e=>{setResult(null);setMapping({...mapping,[field]:Number(e.target.value)});}}><option value={-1}>Choose column</option>{columns.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></label>)}<Button disabled={busy||Object.values(mapping).some(i=>i<0)} onClick={()=>void request(csv,mapping)}>Confirm mapping</Button></div>}
    {error&&<p role="alert">{error}</p>}
    {result&&<Button disabled={!result.proposals.length} onClick={()=>onSelect(result.proposals.slice(0,100))}>{result.proposals.length>100?'Select first 100 proposed fixes':'Select proposed fixes'}</Button>}
    {result&&result.proposals.length>100&&<div><p>Up to 100 fixes per approval. Compare again after each batch.</p><Button disabled={busy} onClick={()=>void request(csv,mapping)}>Compare again</Button></div>}
    {result&&<div role="status"><p className="font-bold">{result.new} new · {result.known} known · {result.gone} gone from file</p><p>{result.proposals.length} fixes proposed · {result.duplicates} duplicates skipped</p><p className="text-muted">{result.scope}</p></div>}
  </div></details>;
}
