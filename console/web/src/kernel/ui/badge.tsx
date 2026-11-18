import type { ReactNode } from 'react';
import { cx } from './cx.ts';
import type { Icon } from './icons.ts';

/** Red means a real problem only. */
export type Tone = 'plain' | 'info' | 'ok' | 'warn' | 'danger';
const TONES: Record<Tone, string> = {
  plain: 'bg-muted text-foreground',
  info: 'bg-info-soft text-info',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
};

export function Badge(props: { tone?: Tone; icon?: Icon; children: ReactNode; className?: string }) {
  const Mark = props.icon;
  return (
    <span
      data-part="badge"
      data-badge-tone={props.tone ?? 'plain'}
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[props.tone ?? 'plain'],
        props.className,
      )}
    >
      {Mark && <Mark aria-hidden className="size-3.5" />}
      {props.children}
    </span>
  );
}

/** A moving grey bar in the place of text that is on its way. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cx('block h-3 animate-pulse rounded bg-muted', className)} />;
}
