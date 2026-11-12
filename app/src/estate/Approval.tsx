import {useEffect,useState} from 'react';
import {useCreate} from '@refinedev/core';
import {estateRequest} from './provider.ts';
import {Button} from '../ui.tsx';
type Item={id:string;revision:number;name:string};
type Plan={id:string;requester:string;approver:string;state:string;items:Item[];result:{name:string;finding:string}[]|null};
type Event={seq:number;action:string;actor:string;at:string};
export function EstateApproval({selection,onDone,mode='MOCK',token=''}:{selection:Item[];onDone:()=>void;mode?:string;token?:string}) {
  const [person,setPerson]=useState(mode==='LIVE'?'signed':'requester'),[plans,setPlans]=useState<Plan[]>([]),[events,setEvents]=useState<Event[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const prefix=mode==='LIVE'?'/live':'';
  const {mutateAsync}=useCreate();
  const headers=()=>({'Content-Type':'application/json',...(mode==='LIVE'?{Authorization:'Bearer '+token}:{'x-estate-person':person}),...(person==='signed'?{'x-df-session':sessionStorage.getItem('defense-factory.session')??''}:{})});
  async function refresh(){const result=await estateRequest(prefix+'/plans',{headers:headers()});setPlans(result.data);setEvents(result.events);}
  useEffect(()=>{void refresh().catch(()=>setError('Approval list unavailable'));},[]);
  async function propose(){setBusy(true);setError('');try{await mutateAsync({resource:mode==='LIVE'?'live-plans':'plans',values:{resources:selection.map(({id,revision})=>({id,revision}))},meta:{headers:headers()}});await refresh();onDone();}catch(e){setError(e instanceof Error?e.message:'Proposal refused');}finally{setBusy(false);}}
  async function approve(id:string){setBusy(true);setError('');try{await estateRequest(`${prefix}/plans/${id}/approve`,{method:'POST',headers:headers(),body:'{}'});await refresh();onDone();}catch(e){setError(e instanceof Error?e.message:'Approval refused');}finally{setBusy(false);}}
  return <section className="space-y-3 rounded-xl border border-line p-4" aria-label="Estate approvals">
    <div className="flex flex-wrap items-center gap-3">{mode==='MOCK'?<label>Sample role <select aria-label="Estate acting person" value={person} onChange={e=>setPerson(e.target.value)}><option value="requester">Sample requester</option><option value="approver">Sample approver</option><option value="signed">Signed-in person (Cognito/passkey)</option></select></label>:<span>Signed-in person · Cognito/passkey roles</span>}<Button disabled={busy||person==='approver'||!selection.length||selection.length>100} onClick={()=>void propose()}>Propose selected fixes</Button><Button disabled={busy} onClick={()=>void refresh().catch(()=>setError('Approval list unavailable'))}>Refresh approvals</Button></div>
    <p className="text-muted">{mode==='MOCK'?'MOCK only':'LIVE · enables S3 versioning on owned test buckets only'} · up to 100 findings · a different person approves.</p>
    {error&&<p role="alert">{error}</p>}
    {plans.map(plan=><div key={plan.id} className="rounded-xl bg-surface-2 p-3" data-testid="estate-plan"><p><strong>{plan.items.length} {mode==='MOCK'?'sample':'live test'} fixes · {plan.state}</strong> · requested by {plan.requester}</p><details><summary>Frozen selection</summary>{plan.items.map(item=><p key={item.id}>{item.name} · version {item.revision}</p>)}</details>{plan.state==='pending'&&<Button disabled={busy||person==='requester'} variant="go" onClick={()=>void approve(plan.id)}>Approve &amp; apply {mode==='MOCK'?'sample':'live'}</Button>}{plan.state==='done'&&<p role="status">✓ {plan.result?.length} fixed and re-read · {mode==='MOCK'?'TEST approval':'AWS readback confirmed'} · {plan.approver}</p>}{['running','unknown'].includes(plan.state)&&<p role="alert">{plan.result?.length??0} confirmed. Result needs checking; no retry is sent.</p>}</div>)}
    <details><summary>Estate audit trail · {events.length} recent steps</summary>{events.map(e=><p key={e.seq}>{e.action} · {e.actor} · {new Date(e.at.replace(' ','T')+'Z').toLocaleString('en-SG',{timeZone:'Asia/Singapore'})} SGT</p>)}</details>
  </section>;
}
