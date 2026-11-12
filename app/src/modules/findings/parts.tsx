// Small parts every findings screen uses. Severity colours are used here and nowhere else.
import { CircleCheck, CircleDot, Clock, ShieldOff } from 'lucide-react';
import { cn } from 'cn';
import { cap, day, due } from '@/kernel/format.ts';
import type { Severity, Status } from '@/kernel/types.ts';
import type { BaseRecord } from '@refinedev/core';

export interface FindingRow extends BaseRecord {
  id: string; module: string; rule: string; title: string; severity: Severity; status: Status; first_seen: string; due_at: string; fixed_at: string | null;
  revision: number; resource_id: string; resource: string; type: string; region: string; owner: string; account: string; env: string;
}

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];
export const STATUSES: Status[] = ['open', 'requested', 'fixed', 'accepted'];
export const STATUS_LABEL: Record<Status, string> = { open: 'Open', requested: 'Waiting for approval', fixed: 'Fixed', accepted: 'Risk accepted' };

const SEVERITY_CLASS: Record<Severity, string> = {
  critical: 'bg-critical-soft text-critical', high: 'bg-high-soft text-high', medium: 'bg-medium-soft text-medium', low: 'bg-low-soft text-low',
};
export const SEVERITY_DOT: Record<Severity, string> = { critical: 'bg-critical', high: 'bg-high', medium: 'bg-medium', low: 'bg-low' };

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold', SEVERITY_CLASS[severity], className)}><span className={cn('size-1.5 rounded-full', SEVERITY_DOT[severity])} />{cap(severity)}</span>;
}

const STATUS_STYLE: Record<Status, { cls: string; icon: typeof Clock }> = {
  open: { cls: 'text-foreground', icon: CircleDot },
  requested: { cls: 'text-info', icon: Clock },
  fixed: { cls: 'text-ok', icon: CircleCheck },
  accepted: { cls: 'text-muted-foreground', icon: ShieldOff },
};
const STATUS_SHORT: Record<Status, string> = { open: 'Open', requested: 'Waiting', fixed: 'Fixed', accepted: 'Accepted' };
export function StatusBadge({ status, short, className }: { status: Status; short?: boolean; className?: string }) {
  const s = STATUS_STYLE[status];
  return <span title={STATUS_LABEL[status]} className={cn('inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap', s.cls, className)}><s.icon className="size-3.5" />{(short ? STATUS_SHORT : STATUS_LABEL)[status]}</span>;
}

/** "3 days late" in red, "due in 2 days" in amber; a fixed finding shows when it was fixed. */
export function DueText({ row, now }: { row: Pick<FindingRow, 'status' | 'due_at' | 'fixed_at'>; now: string }) {
  if (row.status === 'fixed') return <span className="text-muted-foreground">fixed {row.fixed_at ? day(row.fixed_at).replace(/ \d{4}$/, '') : ''}</span>;
  if (row.status === 'accepted') return <span className="text-muted-foreground">no date</span>;
  const d = due(row.due_at, now);
  return <span className={cn('font-medium', d.late ? 'text-critical' : d.soon ? 'text-high' : 'text-muted-foreground')}>{d.text}</span>;
}
