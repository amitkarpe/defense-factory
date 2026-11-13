import type { ReactNode } from 'react';
import { cx } from './cx.ts';
import { AlertIcon, type Icon } from './icons.ts';

/** A calm message in the place of content: nothing here, or nothing matches. It does not look like an error. */
export function EmptyState(props: { icon: Icon; title: string; text?: string; children?: ReactNode }) {
  const Mark = props.icon;
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <Mark aria-hidden className="size-8 text-muted-foreground" />
      <p className="text-base font-semibold">{props.title}</p>
      {props.text && <p className="max-w-prose text-sm text-muted-foreground">{props.text}</p>}
      {props.children}
    </div>
  );
}

/** Something failed. It says what, in the server's words, and what to do. */
export function ErrorState(props: { title: string; text: string; children?: ReactNode; className?: string }) {
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center',
        props.className,
      )}
    >
      <AlertIcon aria-hidden className="size-8 text-danger" />
      <p className="text-base font-semibold">{props.title}</p>
      <p className="max-w-prose text-sm text-muted-foreground">{props.text}</p>
      {props.children}
    </div>
  );
}

/** A band across the page for something the person must know now. */
export function Banner(props: { tone: 'warn' | 'danger'; icon: Icon; children: ReactNode }) {
  const Mark = props.icon;
  return (
    <div
      role="alert"
      className={cx(
        'flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm font-medium',
        props.tone === 'warn' ? 'bg-warn-soft text-warn' : 'bg-danger-soft text-danger',
      )}
    >
      <Mark aria-hidden className="size-4 shrink-0" />
      {props.children}
    </div>
  );
}
