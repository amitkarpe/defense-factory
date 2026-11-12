import type { ComponentProps } from 'react';
import { cn } from '../ui.tsx';

/** A labelled drop-down in the page's own look. `options` come from the server's facets. */
export function Select({ label, options, allLabel, className, ...props }:
  { label: string; options: string[]; allLabel: string } & Omit<ComponentProps<'select'>, 'children'>) {
  return (
    <label className="flex items-center gap-2 text-muted">
      <span className="text-sm font-bold">{label}</span>
      <select aria-label={`Estate ${label.toLowerCase()}`}
        className={cn('rounded-full border-2 border-line bg-surface px-4 py-2 text-ink', className)} {...props}>
        <option value="">{allLabel}</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>
  );
}
