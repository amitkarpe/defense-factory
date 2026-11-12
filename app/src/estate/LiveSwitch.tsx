import {useState} from 'react';
import {estateRequest} from './provider.ts';
import {Button} from '../ui.tsx';
export function LiveSwitch({onLive}:{onLive:(token:string,at:string)=>void}) {
  const [token,setToken]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function unlock(){setBusy(true);setError('');try{const headers={'Content-Type':'application/json',Authorization:'Bearer '+token};await estateRequest('/live/unlock',{method:'POST',headers,body:'{}'});const result=await estateRequest('/live/refresh',{method:'POST',headers,body:'{}'});onLive(token,result.at);setToken('');}catch{setError('Live mode locked or unavailable. Check the local token and lab access.');}finally{setBusy(false);}}
  return <details className="rounded-xl border border-line p-3"><summary>🔑 Use the live lab</summary><p>Reads the lab only. Fixes need a signed-in requester and a different approver.</p><label>Local live token <input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} /></label><Button disabled={busy||!token} onClick={()=>void unlock()}>{busy?'Reading lab…':'Unlock live lab'}</Button>{error&&<p role="alert">{error}</p>}</details>;
}
