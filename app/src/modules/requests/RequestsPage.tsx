// Change requests: who asked, for what, and who decided. A manager who is not the requester approves or rejects here.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useCustomMutation, useList, useOne } from '@refinedev/core';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, Inbox, X } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/kernel/Shell.tsx';
import { ago, plural, when } from '@/kernel/format.ts';
import { useSession } from '@/kernel/session.tsx';
import { SeverityBadge, StatusBadge, type FindingRow } from '../findings/parts.tsx';

interface RequestRow { [key: string]: unknown; id: string; state: 'pending' | 'done' | 'rejected' | 'stale'; requester: string; approver: string | null; reason: string; decision_reason: string | null; created_at: string; decided_at: string | null; count: number; titles: string }
const STATES = [['pending', 'Waiting'], ['done', 'Approved and applied'], ['rejected', 'Rejected'], ['all', 'All']] as const;
const STATE_STYLE: Record<RequestRow['state'], string> = { pending: 'bg-info-soft text-info', done: 'bg-ok-soft text-ok', rejected: 'bg-critical-soft text-critical', stale: 'bg-muted text-muted-foreground' };
const STATE_LABEL: Record<RequestRow['state'], string> = { pending: 'Waiting', done: 'Applied', rejected: 'Rejected', stale: 'Retired' };

export function RequestsPage() {
  const [params, setParams] = useSearchParams();
  const state = params.get('state') ?? 'pending', open = params.get('open');
  const { result, query } = useList<RequestRow>({ resource: 'requests', filters: state === 'all' ? [] : [{ field: 'state', operator: 'eq', value: state }], pagination: { mode: 'off' } });
  const { meta } = useSession();
  const set = (changes: Record<string, string | null>) => setParams(p => { for (const [k, v] of Object.entries(changes)) v ? p.set(k, v) : p.delete(k); return p; }, { replace: true });
  const rows = result.data ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <PageHeader title="Requests" subtitle="An ops engineer asks. A manager, who is another person, approves. Then the fix runs and the finding is checked again." />
      <div className="flex flex-wrap gap-2" role="tablist">
        {STATES.map(([id, label]) => <button key={id} role="tab" aria-selected={state === id} onClick={() => set({ state: id, open: null })}
          className={cn('rounded-full border px-3 py-1 text-sm font-medium', state === id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>{label}</button>)}
      </div>
      {query.isError ? <div role="alert" className="rounded-xl border p-8 text-center"><p className="font-semibold">The requests did not load</p><p className="text-muted-foreground">{query.error.message}</p><Button className="mt-3" onClick={() => query.refetch()}>Retry</Button></div>
        : query.isLoading ? <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-20" />)}</div>
        : rows.length === 0 ? <div className="rounded-xl border p-10 text-center text-muted-foreground"><Inbox className="mx-auto mb-2 size-8" />No requests here.</div>
        : <ul className="space-y-2">{rows.map(r => (
          <li key={r.id} className="rounded-xl border bg-card" data-testid="request">
            <button className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 p-4 text-left" aria-expanded={open === r.id} onClick={() => set({ open: open === r.id ? null : r.id })}>
              {open === r.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              <div className="min-w-0">
                <p className="font-semibold"><span className="font-mono text-sm text-muted-foreground">{r.id}</span> · {r.requester} asked to fix {plural(r.count, 'finding')}</p>
                <p className="truncate text-muted-foreground">“{r.reason}” · {r.titles}</p>
              </div>
              <div className="text-right"><span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', STATE_STYLE[r.state])}>{STATE_LABEL[r.state]}</span>
                <p className="mt-1 text-sm text-muted-foreground">{r.decided_at ? `${r.approver} · ${when(r.decided_at)}` : ago(r.created_at, meta.now)}</p></div>
            </button>
            {open === r.id && <RequestItems request={r} />}
          </li>))}</ul>}
    </div>
  );
}

function RequestItems({ request: r }: { request: RequestRow }) {
  const { me, meta } = useSession();
  const client = useQueryClient();
  const { result } = useOne<{ [key: string]: unknown; items: FindingRow[] }>({ resource: 'requests', id: r.id });
  const decide = useCustomMutation();
  const [reason, setReason] = useState<string | null>(null);
  const mine = r.requester === me.name, canDecide = r.state === 'pending' && me.role === 'manager' && !mine;
  const act = (what: 'approve' | 'reject', values: object, message: string) => decide.mutate(
    { url: `/requests/${r.id}/${what}`, method: 'post', values, successNotification: () => ({ type: 'success', message }), errorNotification: e => ({ type: 'error', message: 'The decision was refused', description: e?.message }) },
    { onSuccess: () => { setReason(null); void client.invalidateQueries(); } });
  const managers = meta.people.filter(p => p.role === 'manager' && p.name !== r.requester).map(p => p.name).join(' or ');
  return (
    <div className="space-y-3 border-t p-4">
      {!result ? <Skeleton className="h-24" /> : (
        <ul className="max-h-64 divide-y overflow-auto rounded-lg border text-sm">
          {result.items.map(f => <li key={f.id}><Link to={`/findings/${f.id}`} className="grid grid-cols-[6.5rem_1fr_10rem_11rem] items-center gap-3 px-3 py-1.5 hover:bg-muted">
            <SeverityBadge severity={f.severity} /><span className="truncate font-medium">{f.title} <span className="font-mono text-xs font-normal text-muted-foreground">{f.resource}</span></span>
            <span className="truncate text-muted-foreground">{f.account}</span><StatusBadge status={f.status} /></Link></li>)}
        </ul>)}
      {r.decision_reason && <p className="text-muted-foreground">Decision note: “{r.decision_reason}”</p>}
      {r.state === 'pending' && (canDecide ? (reason === null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button data-testid="approve" disabled={decide.mutation.isPending} onClick={() => act('approve', {}, `${r.id} approved and applied · TEST approval on sample data`)}><Check />Approve and apply {plural(r.count, 'fix', 'fixes')}</Button>
          <Button variant="outline" data-testid="reject" onClick={() => setReason('')}><X />Reject</Button>
        </div>
      ) : (
        <div className="space-y-2">
          <Textarea autoFocus aria-label="Why do you reject it?" placeholder="Why do you reject it?" rows={2} value={reason} onChange={e => setReason(e.target.value)} />
          <div className="flex gap-2"><Button variant="destructive" disabled={reason.trim().length < 3 || decide.mutation.isPending} onClick={() => act('reject', { reason }, `${r.id} rejected`)}>Reject</Button><Button variant="outline" onClick={() => setReason(null)}>Cancel</Button></div>
        </div>
      )) : <p className="rounded-lg bg-muted p-3 text-muted-foreground">{mine ? `You asked for this. Another person must approve: ${managers}.` : `Waiting for a manager: ${managers}.`}</p>)}
    </div>
  );
}
