// Screen 3: one finding. What it is, why it matters, who asked, who may approve, and everything that happened to it.
import { useState } from 'react';
import { useOne } from '@refinedev/core';
import { Button, Card, cn } from '../ui.tsx';
import { ROLE, ago, cap, plural, post, whenSgt, type Finding, type Role } from './api.ts';
import { useConsole } from './Console.tsx';
import { DueText, Field, SeverityBadge, Skeleton, StatusText } from './parts.tsx';
import { ALL_OPEN, go } from './route.ts';

interface Rule { why: string; expected: string; found: string; fix: string }
interface Request { id: string; state: string; requester: string; approver: string | null; reason: string; created_at: string; decided_at: string | null }
interface Event { at: string; actor: string; role: string; action: string; request_id?: string | null; detail: string }
interface DetailData { [key: string]: unknown; finding: Finding; rule: Rule; request: Request | null; timeline: Event[]; slaDays: number }

const WORDS: Record<string, (e: Event) => string> = {
  found: e => `Found by the ${e.actor.toLowerCase()}`, requested: e => `${e.actor} asked for a fix`, approved: e => `${e.actor} approved`, rejected: e => `${e.actor} rejected the request`,
  fixed: () => 'Fix applied', 're-checked': () => 'Checked again: compliant',
};
const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex justify-between gap-4 border-b border-line py-1.5 last:border-0"><dt className="text-muted">{label}</dt><dd className="text-right font-bold">{children}</dd></div>;

export function Detail({ id }: { id: string }) {
  const { meta } = useConsole();
  const { result, query } = useOne<DetailData>({ resource: 'findings', id, queryOptions: { retry: 1 }, errorNotification: false });
  if (query.isError) return <div role="alert" className="space-y-3 p-10 text-center"><p className="text-lg font-bold">{query.error.message}</p><Button variant="go" onClick={() => go(ALL_OPEN)}>Back to the findings</Button></div>;
  if (!result?.finding) return <div className="space-y-4"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  const { finding: f, rule, request, timeline } = result;
  return (
    <div data-testid="detail" className="space-y-4">
      <div>
        <Button variant="quiet" size="sm" onClick={() => (history.length > 1 ? history.back() : go(ALL_OPEN))}>← Findings</Button>
        <h2 className="text-3xl font-bold">{f.title}</h2>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1"><SeverityBadge severity={f.severity} /><StatusText status={f.status} long /><span className="text-muted">{cap(f.module)}</span><span className="font-mono text-sm text-muted">{f.id}</span><DueText row={f} now={meta!.now} /></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-4">
          <Card className="space-y-3 p-5">
            <h3 className="text-sm font-bold tracking-wide text-muted uppercase">🛡️ Why it matters</h3>
            <p className="text-xl">{rule.why}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-ok-bg p-3"><p className="text-xs font-bold text-ok uppercase">Expected</p><p className="font-bold">{rule.expected}</p></div>
              <div className="rounded-2xl bg-crit-bg p-3"><p className="text-xs font-bold text-crit uppercase">Found</p><p className="font-bold">{rule.found}</p></div>
            </div>
            <p className="text-sm text-muted">The fix is one fixed, reviewed command: <code className="rounded-lg bg-surface-2 px-2 py-0.5 font-mono text-ink">{rule.fix}</code> The page and the agent cannot run anything else.</p>
          </Card>
          <Card className="p-5">
            <h3 className="mb-3 text-sm font-bold tracking-wide text-muted uppercase">🕒 What happened</h3>
            <ol data-testid="timeline" className="space-y-3 border-l-2 border-line pl-5">
              {timeline.map((e, i) => {
                let detail: Record<string, string> = {}; try { detail = JSON.parse(e.detail); } catch { /* shown without detail */ }
                const good = e.action === 'fixed' || e.action === 're-checked';
                return <li key={i} className="relative">
                  <span className={cn('absolute top-2 -left-[1.75rem] size-3 rounded-full', good ? 'bg-ok' : e.action === 'rejected' ? 'bg-crit' : e.action === 'found' ? 'bg-muted' : 'bg-brand')} />
                  <p className="font-bold">{(WORDS[e.action] ?? (x => `${x.actor}: ${x.action}`))(e)}{e.request_id && <span className="ml-2 rounded-lg bg-surface-2 px-2 py-0.5 font-mono text-xs text-muted">{e.request_id}</span>}</p>
                  {(detail.reason || detail.note) && <p className="text-muted">“{detail.reason ?? detail.note}”</p>}
                  <p className="text-sm text-muted">{whenSgt(e.at)}{e.role in ROLE && !good ? ` · ${ROLE[e.role as Role]}` : ''}</p></li>;
              })}
            </ol>
          </Card>
        </div>
        <div className="space-y-4">
          <RequestBox finding={f} request={request} />
          <Card className="p-5">
            <h3 className="mb-2 text-sm font-bold tracking-wide text-muted uppercase">📦 Resource</h3>
            <dl className="text-sm">
              <Fact label="Name"><span className="font-mono text-xs break-all">{f.resource}</span></Fact><Fact label="Type">{f.type}</Fact><Fact label="Account">{f.account} ({f.env})</Fact>
              <Fact label="Region">{f.region}</Fact><Fact label="Owner">{f.owner} team</Fact><Fact label="First seen">{whenSgt(f.first_seen)}</Fact><Fact label="Time allowed">{plural(result.slaDays, 'day')} for {f.severity}</Fact>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** The requester and approver box. It always says who asked, who may approve, and why this person can or cannot act. */
function RequestBox({ finding: f, request }: { finding: Finding; request: Request | null }) {
  const { me, meta, say, refresh } = useConsole();
  const [reason, setReason] = useState(''), [rejecting, setRejecting] = useState(false), [busy, setBusy] = useState(false);
  if (!me || !meta) return null;
  const managers = meta.people.filter(p => p.role === 'manager').map(p => p.name);
  const act = async (path: string, body: unknown, done: (out: { id: string; fixed?: number }) => string) => {
    setBusy(true);
    try { say(done(await post(path, body))); setReason(''); setRejecting(false); refresh(); } catch (e) { say(`Refused. ${(e as Error).message}`, true); } finally { setBusy(false); }
  };
  const note = (text: string) => <p className="rounded-2xl bg-surface-2 p-3 text-muted">{text}</p>;
  let body: React.ReactNode;
  if (f.status === 'open') body = me.role === 'ops' ? <div className="space-y-3">
    <p>Ask for the fix. A manager must approve before anything changes.</p>
    <Field aria-label="Why is this fix needed?" data-testid="detail-reason" placeholder="Why is this fix needed?" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
    <Button variant="go" className="w-full" data-testid="detail-request" disabled={reason.trim().length < 3 || busy} onClick={() => void act('/requests', { reason, ids: [{ id: f.id, revision: f.revision }] }, out => `${out.id} waits for a manager`)}>🔧 Request fix</Button>
  </div> : note(me.role === 'manager' ? 'Nobody asked for this fix yet. An ops engineer asks; you approve.' : 'You can read this finding. An ops engineer asks for the fix.');
  else if (f.status === 'requested' && request) {
    const mine = request.requester === me.name, canDecide = me.role === 'manager' && !mine;
    body = <div className="space-y-3">
      <div className="rounded-2xl bg-brand-soft p-3"><p className="font-bold text-brand">{request.requester} asked {ago(request.created_at, new Date().toISOString())}</p><p>“{request.reason}”</p><p className="text-sm text-muted">Request <span className="font-mono">{request.id}</span></p></div>
      {canDecide ? rejecting ? <div className="space-y-2">
        <Field autoFocus aria-label="Why do you reject it?" data-testid="reject-reason" placeholder="Why do you reject it?" rows={2} value={reason} onChange={e => setReason(e.target.value)} />
        <div className="flex gap-2"><Button className="flex-1 border-crit text-crit" data-testid="reject-confirm" disabled={reason.trim().length < 3 || busy} onClick={() => void act(`/requests/${request.id}/reject`, { reason }, out => `${out.id} rejected`)}>Reject</Button><Button variant="quiet" onClick={() => setRejecting(false)}>Cancel</Button></div>
      </div> : <div className="space-y-2">
        <Button variant="go" className="w-full" data-testid="approve" disabled={busy} onClick={() => void act(`/requests/${request.id}/approve`, {}, out => `${out.id} approved and applied · ${plural(out.fixed ?? 0, 'finding')} fixed and checked again · TEST approval on sample data`)}>✓ Approve and apply</Button>
        <Button className="w-full" data-testid="reject" onClick={() => setRejecting(true)}>✕ Reject</Button>
        <p className="text-sm text-muted">Approve covers every finding in {request.id}.</p>
      </div> : note(mine ? `You asked for this. Another person must approve: ${managers.filter(m => m !== me.name).join(' or ')}.` : `Waiting for a manager: ${managers.join(' or ')}. ${ROLE[me.role]}s cannot approve.`)}
    </div>;
  } else if (f.status === 'fixed') body = <div className="rounded-2xl bg-ok-bg p-3"><p className="font-bold text-ok">✓ Fixed and checked again</p>
    {request?.state === 'done' ? <p className="text-sm">Asked by {request.requester} · approved by {request.approver} · {request.decided_at && whenSgt(request.decided_at)}</p> : <p className="text-sm text-muted">Sample history, from before this console.</p>}</div>;
  else body = note('The risk of this finding was accepted (sample history). It is not counted as open.');
  return <Card className="border-2 border-brand p-5"><h3 className="text-sm font-bold tracking-wide text-muted uppercase">Request and approval</h3><p className="mb-3 text-sm text-muted">You are {me.name}, {ROLE[me.role].toLowerCase()}</p>{body}</Card>;
}
