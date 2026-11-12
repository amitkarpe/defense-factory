// "Request fix" for a selection. It only asks: nothing changes until another person, a manager, approves.
import { useState } from 'react';
import { useCreate, useList } from '@refinedev/core';
import { useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { toFilters } from '@/kernel/providers.ts';
import { num, plural } from '@/kernel/format.ts';
import type { Selection } from '@/kernel/grid/selection.ts';
import type { FindingRow } from './parts.tsx';

export const MAX_ITEMS = 500; // the server's limit; the server checks it again

interface Props { open: boolean; onOpenChange: (open: boolean) => void; selection: Selection<FindingRow>; filters: Record<string, string>; onDone: () => void }

export function RequestDialog({ open, onOpenChange, selection, filters, onDone }: Props) {
  const [reason, setReason] = useState('');
  const client = useQueryClient();
  // "All that match": ask the server how many of them are open. Only open findings can be requested.
  const openMatching = useList<FindingRow>({ resource: 'findings', filters: toFilters({ ...filters, status: 'open' }), pagination: { currentPage: 1, pageSize: 1 }, queryOptions: { enabled: open && selection.all } });
  const picked = selection.all ? [] : [...selection.rows.values()];
  const openPicked = picked.filter(r => r.status === 'open');
  const count = selection.all ? Math.max(0, (openMatching.result.total ?? 0) - [...selection.except.values()].filter(r => r.status === 'open').length) : openPicked.length;
  const skipped = selection.all ? 0 : picked.length - openPicked.length;
  const tooMany = count > MAX_ITEMS;
  const { mutate, mutation } = useCreate<{ id: string; count: number }>();

  const submit = () => mutate({
    resource: 'requests',
    values: selection.all ? { reason, filter: filters, except: [...selection.except.keys()] } : { reason, ids: openPicked.map(r => ({ id: r.id, revision: r.revision })) },
    successNotification: data => ({ type: 'success', message: `${data?.data.id} waits for a manager`, description: `${plural(data?.data.count ?? 0, 'finding')} · nothing changes until it is approved` }),
    errorNotification: error => ({ type: 'error', message: 'The request was refused', description: error?.message }),
  }, { onSuccess: () => { setReason(''); onOpenChange(false); onDone(); void client.invalidateQueries(); } });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request a fix for {plural(count, 'finding')}</DialogTitle>
          <DialogDescription>A manager approves before anything changes. This is sample data: the fix changes sample rows only.</DialogDescription>
        </DialogHeader>
        {tooMany && <p role="alert" className="flex gap-2 rounded-lg bg-high-soft p-3 text-sm text-high"><TriangleAlert className="mt-0.5 size-4 shrink-0" />One request holds up to {num(MAX_ITEMS)} findings. Narrow the filter, or select fewer.</p>}
        {count === 0 && !openMatching.query.isFetching && <p role="alert" className="rounded-lg bg-muted p-3 text-sm">No open finding is in this selection. Only open findings can be requested.</p>}
        {skipped > 0 && <p className="text-sm text-muted-foreground">{plural(skipped, 'selected finding')} {skipped === 1 ? 'is' : 'are'} not open and will be left out.</p>}
        {openPicked.length > 0 && (
          <ul className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
            {openPicked.slice(0, 3).map(r => <li key={r.id} className="truncate"><span className="font-medium">{r.title}</span> <span className="font-mono text-xs text-muted-foreground">{r.resource}</span></li>)}
            {openPicked.length > 3 && <li className="text-muted-foreground">and {num(openPicked.length - 3)} more</li>}
          </ul>
        )}
        <label className="space-y-1.5 text-sm font-medium">Why is this fix needed?
          <Textarea data-testid="request-reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="The approver reads this first." rows={3} maxLength={500} autoFocus />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button data-testid="request-submit" disabled={count === 0 || tooMany || reason.trim().length < 3 || mutation.isPending} onClick={submit}>{mutation.isPending ? 'Sending…' : `Request fix for ${num(count)}`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
