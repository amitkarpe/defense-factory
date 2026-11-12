// Parts the console needs and the app did not have: a menu, a dialog, a filter menu, a skeleton, and the finding badges.
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../ui.tsx';
import { cap, day, due, num, type Finding, type Severity, type Status } from './api.ts';

// One listener closes any open menu on a click outside it, or on Escape.
if (typeof document !== 'undefined') {
  document.addEventListener('click', e => { for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]')) if (!d.contains(e.target as Node)) d.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const d of document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]')) d.open = false; });
}
/** A drop-down menu made from <details>. `closeOnPick` closes it when a choice inside is clicked. */
export function Menu({ label, testid, active, align = 'left', closeOnPick, children, className }: { label: ReactNode; testid?: string; active?: boolean; align?: 'left' | 'right'; closeOnPick?: boolean; children: ReactNode; className?: string }) {
  return (
    <details data-menu className="relative">
      <summary data-testid={testid} className={cn('flex cursor-pointer list-none items-center gap-1.5 rounded-full border-2 px-3.5 py-1.5 text-sm font-bold [&::-webkit-details-marker]:hidden', active ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-surface hover:bg-surface-2', className)}>{label}</summary>
      <div className={cn('absolute z-30 mt-1 max-h-80 min-w-56 overflow-auto rounded-2xl border-2 border-line bg-surface p-1.5 shadow-lg', align === 'right' ? 'right-0' : 'left-0')}
        onClick={e => { if (closeOnPick && (e.target as HTMLElement).closest('button')) (e.currentTarget.parentElement as HTMLDetailsElement).open = false; }}>{children}</div>
    </details>
  );
}
export const MenuItem = ({ className, ...props }: React.ComponentProps<'button'>) => <button type="button" className={cn('flex w-full items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm hover:bg-surface-2', className)} {...props} />;

export interface FacetOption { value: string; label?: string; count?: number }
/** A filter menu. The choices and their counts come from the server. */
export function FacetMenu({ label, options, selected, onChange, single, testid }: { label: string; options: FacetOption[]; selected: string[]; onChange: (values: string[]) => void; single?: boolean; testid?: string }) {
  const text = (v: string) => options.find(o => o.value === v)?.label ?? v;
  const pick = (v: string) => onChange(single ? (selected.includes(v) ? [] : [v]) : selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);
  return (
    <span className="inline-flex items-center">
      <Menu testid={testid} active={selected.length > 0} closeOnPick={single}
        label={selected.length ? <>{label}: <span className="max-w-40 truncate">{selected.length > 2 ? `${selected.length} chosen` : selected.map(text).join(', ')}</span></> : <>{label} ▾</>}>
        {options.map(o => (
          <MenuItem key={o.value} role="menuitemcheckbox" aria-checked={selected.includes(o.value)} data-testid={testid && `${testid}-${o.value}`} onClick={() => pick(o.value)}>
            <span className={cn('grid size-5 place-items-center rounded-md border-2 text-xs', selected.includes(o.value) ? 'border-go bg-go text-on-go' : 'border-line')}>{selected.includes(o.value) && '✓'}</span>
            <span className="flex-1 truncate">{o.label ?? o.value}</span>{o.count !== undefined && <span className="tabular text-xs text-muted">{num(o.count)}</span>}
          </MenuItem>
        ))}
      </Menu>
      {selected.length > 0 && <button aria-label={`Clear ${label}`} className="-ml-1 rounded-full px-2 py-1 text-sm font-bold text-muted hover:text-ink" onClick={() => onChange([])}>✕</button>}
    </span>
  );
}

/** A dialog in the page's look, on the browser's own <dialog>: focus trap, Escape and backdrop come with it. */
export function Modal({ open, onClose, title, children, className }: { open: boolean; onClose: () => void; title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className={cn('m-auto w-[min(34rem,calc(100vw-2rem))] rounded-3xl border-2 border-line bg-surface p-0 text-ink backdrop:bg-black/40', className)}>
      {open && <div className="space-y-4 p-6">{children}</div>}
    </dialog>
  );
}
export const Skeleton = ({ className, style }: { className?: string; style?: React.CSSProperties }) => <div className={cn('animate-pulse rounded-lg bg-surface-2', className)} style={style} />;
export const Field = ({ className, ...props }: React.ComponentProps<'textarea'>) => <textarea className={cn('w-full rounded-2xl border-2 border-line bg-surface p-3', className)} {...props} />;

export const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];
export const STATUSES: Status[] = ['open', 'requested', 'fixed', 'accepted'];
export const STATUS_LABEL: Record<Status, string> = { open: 'Open', requested: 'Waiting for approval', fixed: 'Fixed', accepted: 'Risk accepted' };
/** The app had three state colours (ok, warn, crit). Four severities reuse them: critical, high, then brand and muted. */
export const SEVERITY_CLASS: Record<Severity, string> = { critical: 'bg-crit-bg text-crit', high: 'bg-warn-bg text-warn', medium: 'bg-brand-soft text-brand', low: 'bg-surface-2 text-muted' };
export const SEVERITY_COLOR: Record<Severity, string> = { critical: 'var(--crit)', high: 'var(--warn)', medium: 'var(--brand)', low: 'var(--muted)' };
export const SeverityBadge = ({ severity }: { severity: Severity }) => <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap', SEVERITY_CLASS[severity])}>{cap(severity)}</span>;
const STATUS_SHORT: Record<Status, string> = { open: '○ Open', requested: '⏳ Waiting', fixed: '✓ Fixed', accepted: '– Accepted' };
const STATUS_CLASS: Record<Status, string> = { open: '', requested: 'text-brand', fixed: 'text-ok', accepted: 'text-muted' };
export const StatusText = ({ status, long }: { status: Status; long?: boolean }) => <span title={STATUS_LABEL[status]} className={cn('font-bold whitespace-nowrap', STATUS_CLASS[status])}>{long ? `${STATUS_SHORT[status].split(' ')[0]} ${STATUS_LABEL[status]}` : STATUS_SHORT[status]}</span>;
export function DueText({ row, now }: { row: Pick<Finding, 'status' | 'due_at' | 'fixed_at'>; now: string }) {
  if (row.status === 'fixed') return <span className="text-muted">fixed {row.fixed_at ? day(row.fixed_at) : ''}</span>;
  if (row.status === 'accepted') return <span className="text-muted">no date</span>;
  const d = due(row.due_at, now);
  return <span className={cn('font-bold', d.late ? 'text-crit' : d.soon ? 'text-warn' : 'text-muted')}>{d.text}</span>;
}
