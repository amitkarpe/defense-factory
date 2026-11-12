// Screen 3: one finding. What it is, why it matters, who asked, who may approve, and everything that happened to it.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useCreate, useCustomMutation, useOne } from '@refinedev/core';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CircleCheck, Clock, Eye, FileSearch, RotateCcw, ShieldCheck, Terminal, UserRound, Wrench, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ago, cap, plural, when } from '@/kernel/format.ts';
import { useSession } from '@/kernel/session.tsx';
import { ROLE_LABEL, type Role } from '@/kernel/types.ts';
import { DueText, SeverityBadge, StatusBadge, type FindingRow } from './parts.tsx';

interface Rule { id: string; why: string; expected: string; found: string; fix: string }
interface Request { id: string; state: string; requester: string; approver: string | null; reason: string; decision_reason: string | null; created_at: string; decided_at: string | null }
interface Event { seq: number; at: string; actor: string; role: string; action: string; request_id?: string | null; detail: string }
interface Detail { [key: string]: unknown; finding: FindingRow; rule: Rule; request: Request | null; timeline: Event[]; slaDays: number }

function Panel({ title, icon: Icon, children, className }: { title: string; icon: typeof Clock; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border bg-card p-5', className)}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase"><Icon className="size-4" />{title}</h2>
      {children}
    </section>
  );
}
const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex justify-between gap-4 border-b py-2 last:border-0"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{children}</dd></div>;

export function FindingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { result, query } = useOne<Detail>({ resource: 'findings', id: id!, queryOptions: { retry: 1 } });
  const { meta } = useSession();

  if (query.isError) return (
    <div role="alert" className="grid h-full place-items-center p-10 text-center"><div className="space-y-3">
      <FileSearch className="mx-auto size-10 text-muted-foreground" /><p className="text-lg font-semibold">{query.error.message}</p>
      <Button onClick={() => navigate('/findings')}>Back to the findings</Button>
    </div></div>
  );
  if (!result) return <div className="space-y-4 p-6"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  const { finding: f, rule, request, timeline } = result;

  return (
    <div data-testid="detail" className="mx-auto max-w-6xl space-y-5 p-6">
      <div>
        <button onClick={() => (history.length > 1 ? navigate(-1) : navigate('/findings'))} className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Findings</button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight">{f.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <SeverityBadge severity={f.severity} className="text-sm" /><StatusBadge status={f.status} />
              <span className="text-muted-foreground">{cap(f.module)}</span><span className="font-mono text-sm text-muted-foreground">{f.id}</span>
              <DueText row={f} now={meta.now} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <Panel title="Why it matters" icon={ShieldCheck}>
            <p className="text-lg">{rule.why}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-ok-soft p-3"><p className="text-xs font-semibold text-ok uppercase">Expected</p><p className="font-medium">{rule.expected}</p></div>
              <div className="rounded-lg bg-critical-soft p-3"><p className="text-xs font-semibold text-critical uppercase">Found</p><p className="font-medium">{rule.found}</p></div>
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Terminal className="size-4" />The fix is one fixed, reviewed command:
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{rule.fix}</code>The page and the agent cannot run anything else.</p>
          </Panel>

          <Panel title="What happened" icon={Clock}>
            <ol data-testid="timeline" className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[0.4rem] before:w-px before:bg-border">
              {timeline.map((e, i) => <TimelineItem key={i} event={e} />)}
            </ol>
          </Panel>
        </div>

        <div className="space-y-5">
          <RequestBox finding={f} request={request} />
          <Panel title="Resource" icon={FileSearch}>
            <dl className="text-sm">
              <Fact label="Name"><span className="font-mono text-[0.8rem] break-all">{f.resource}</span></Fact>
              <Fact label="Type">{f.type}</Fact>
              <Fact label="Account">{f.account} <span className="text-muted-foreground">({f.env})</span></Fact>
              <Fact label="Region">{f.region}</Fact>
              <Fact label="Owner">{f.owner} team</Fact>
              <Fact label="First seen">{when(f.first_seen)}</Fact>
              <Fact label="Time allowed">{plural(result.slaDays, 'day')} for {f.severity}</Fact>
            </dl>
            <Link to={`/findings?q=${encodeURIComponent(f.resource)}`} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">All findings on this resource</Link>
          </Panel>
        </div>
      </div>
    </div>
  );
}

const WORDS: Record<string, (e: Event, d: Record<string, string>) => string> = {
  found: e => `Found by the ${e.actor.toLowerCase()}`,
  requested: e => `${e.actor} asked for a fix`,
  approved: e => `${e.actor} approved`,
  rejected: e => `${e.actor} rejected the request`,
  fixed: () => 'Fix applied',
  're-checked': () => 'Checked again: compliant',
  retired: () => 'Request retired: the finding changed after it was asked',
};
function TimelineItem({ event }: { event: Event }) {
  let detail: Record<string, string> = {};
  try { detail = JSON.parse(event.detail); } catch { /* shown without detail */ }
  const good = event.action === 'fixed' || event.action === 're-checked', bad = event.action === 'rejected';
  return (
    <li className="relative pl-7">
      <span className={cn('absolute top-1.5 left-0 size-3.5 rounded-full border-2 border-card', good ? 'bg-ok' : bad ? 'bg-critical' : event.action === 'found' ? 'bg-muted-foreground' : 'bg-info')} />
      <p className="font-medium">{(WORDS[event.action] ?? (e => `${e.actor}: ${e.action}`))(event, detail)}
        {event.request_id && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{event.request_id}</span>}</p>
      {(detail.reason || detail.note) && <p className="text-muted-foreground">“{detail.reason ?? detail.note}”</p>}
      <p className="text-sm text-muted-foreground">{when(event.at)}{event.role !== 'system' && event.role in ROLE_LABEL && !good ? ` · ${ROLE_LABEL[event.role as Role]}` : ''}</p>
    </li>
  );
}

/** The requester and approver box. It always says who asked, who may approve, and why this person can or cannot act. */
function RequestBox({ finding: f, request }: { finding: FindingRow; request: Request | null }) {
  const { me, meta } = useSession();
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const create = useCreate();
  const decide = useCustomMutation();
  const done = () => { setReason(''); setRejecting(false); void client.invalidateQueries(); };
  const refused = (title: string) => (error?: { message?: string }) => ({ type: 'error' as const, message: title, description: error?.message });
  const managers = meta.people.filter(p => p.role === 'manager').map(p => p.name);
  const others = (name: string) => managers.filter(m => m !== name).join(' or ');

  let body: React.ReactNode;
  if (f.status === 'open') {
    body = me.role === 'ops' ? (
      <div className="space-y-3">
        <p>Ask for the fix. A manager must approve before anything changes.</p>
        <Textarea aria-label="Why is this fix needed?" data-testid="detail-reason" placeholder="Why is this fix needed?" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
        <Button className="w-full" data-testid="detail-request" disabled={reason.trim().length < 3 || create.mutation.isPending}
          onClick={() => create.mutate({ resource: 'requests', values: { reason, ids: [{ id: f.id, revision: f.revision }] }, successNotification: d => ({ type: 'success', message: `${(d?.data as { id: string }).id} waits for a manager` }), errorNotification: refused('The request was refused') }, { onSuccess: done })}>
          <Wrench />Request fix</Button>
      </div>
    ) : (
      <Note icon={me.role === 'manager' ? UserRound : Eye}>{me.role === 'manager' ? 'Nobody asked for this fix yet. An ops engineer asks; you approve.' : 'You can read this finding. An ops engineer asks for the fix.'}</Note>
    );
  } else if (f.status === 'requested' && request) {
    const mine = request.requester === me.name, canDecide = me.role === 'manager' && !mine;
    body = (
      <div className="space-y-3">
        <div className="rounded-lg bg-info-soft p-3">
          <p className="font-semibold text-info">{request.requester} asked {ago(request.created_at, new Date().toISOString())}</p>
          <p>“{request.reason}”</p>
          <p className="mt-1 text-sm text-muted-foreground">Request <span className="font-mono">{request.id}</span></p>
        </div>
        {canDecide ? (rejecting ? (
          <div className="space-y-2">
            <Textarea autoFocus aria-label="Why do you reject it?" data-testid="reject-reason" placeholder="Why do you reject it?" rows={2} value={reason} onChange={e => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button variant="destructive" className="flex-1" data-testid="reject-confirm" disabled={reason.trim().length < 3 || decide.mutation.isPending}
                onClick={() => decide.mutate({ url: `/requests/${request.id}/reject`, method: 'post', values: { reason }, successNotification: () => ({ type: 'success', message: `${request.id} rejected` }), errorNotification: refused('The decision was refused') }, { onSuccess: done })}>Reject</Button>
              <Button variant="outline" onClick={() => setRejecting(false)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <Button className="w-full" data-testid="approve" disabled={decide.mutation.isPending}
              onClick={() => decide.mutate({ url: `/requests/${request.id}/approve`, method: 'post', values: {}, successNotification: d => ({ type: 'success', message: `${request.id} approved and applied`, description: `${plural((d?.data as { fixed: number }).fixed, 'finding')} fixed and checked again · TEST approval on sample data` }), errorNotification: refused('The decision was refused') }, { onSuccess: done })}>
              <Check />Approve and apply</Button>
            <Button variant="outline" className="w-full" data-testid="reject" onClick={() => setRejecting(true)}><X />Reject</Button>
            <p className="text-sm text-muted-foreground">Approve covers every finding in {request.id}. <Link className="text-primary hover:underline" to="/requests">See the request</Link></p>
          </div>
        )) : (
          <Note icon={Clock}>{mine ? `You asked for this. Another person must approve: ${others(me.name)}.` : me.role === 'manager' ? 'You asked for this, so you cannot approve it.' : `Waiting for a manager: ${managers.join(' or ')}. ${ROLE_LABEL[me.role]}s cannot approve.`}</Note>
        )}
      </div>
    );
  } else if (f.status === 'fixed') {
    body = <div className="rounded-lg bg-ok-soft p-3"><p className="flex items-center gap-2 font-semibold text-ok"><CircleCheck className="size-4" />Fixed and checked again</p>
      {request?.state === 'done' ? <p className="text-sm">Asked by {request.requester} · approved by {request.approver} · {request.decided_at && when(request.decided_at)}</p> : <p className="text-sm text-muted-foreground">Sample history, from before this console.</p>}</div>;
  } else {
    body = <Note icon={RotateCcw}>The risk of this finding was accepted (sample history). It is not counted as open.</Note>;
  }
  return (
    <section className="rounded-xl border-2 border-primary/30 bg-card p-5">
      <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">Request and approval</h2>
      <p className="mb-3 text-sm text-muted-foreground">You are {me.name}, {ROLE_LABEL[me.role].toLowerCase()}</p>
      {body}
    </section>
  );
}
const Note = ({ icon: Icon, children }: { icon: typeof Clock; children: React.ReactNode }) => <p className="flex gap-2 rounded-lg bg-muted p-3 text-muted-foreground"><Icon className="mt-1 size-4 shrink-0" /><span>{children}</span></p>;
