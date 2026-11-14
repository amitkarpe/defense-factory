import type { ButtonHTMLAttributes, Ref } from 'react';
import { cx } from './cx.ts';
import type { Icon } from './icons.ts';

export type ButtonLook = 'primary' | 'plain' | 'quiet';
const LOOKS: Record<ButtonLook, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  plain: 'border bg-card text-foreground hover:bg-muted',
  quiet: 'text-foreground hover:bg-muted',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: ButtonLook;
  icon?: Icon;
  /** An icon alone: `label` is what a screen reader says. */
  label?: string;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ look = 'plain', icon: Mark, label, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        'inline-flex h-control shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap',
        'disabled:cursor-not-allowed disabled:opacity-60',
        children === undefined ? 'w-control' : 'px-3',
        LOOKS[look],
        className,
      )}
    >
      {Mark && <Mark aria-hidden className="size-4 shrink-0" />}
      {children}
    </button>
  );
}
