import { useId, type FormHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cx } from './cx.ts';
import { SearchIcon } from './icons.ts';

export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
}

/** A search field. Its label is for screen readers; the same words are the hint in the empty field. */
export function SearchField({ label, className, ...rest }: SearchFieldProps) {
  const id = useId();
  return (
    <div className={cx('relative min-w-0', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        id={id}
        type="search"
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        {...rest}
        className="h-control w-full rounded-md border border-input bg-card pr-3 pl-9 text-sm placeholder:text-muted-foreground"
      />
    </div>
  );
}

/** A labelled plain field for a name. The module supplies no layout or colour. */
export function TextField({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <input
        {...rest}
        id={id}
        className="h-control w-full rounded-md border border-input bg-card px-3 text-sm"
      />
    </label>
  );
}
/** A labelled box for a longer text, such as a pasted notice. */
export function TextArea({
  label,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <textarea
        {...rest}
        id={id}
        className="min-h-40 w-full rounded-md border border-input bg-card p-3 font-mono text-sm"
      />
    </label>
  );
}
export function Form(props: FormHTMLAttributes<HTMLFormElement>) {
  return <form {...props} className="flex flex-col gap-3" />;
}
export function FileField(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <TextField {...props} type="file" />;
}
export function SelectField(props: {
  label: string;
  value: number;
  options: readonly string[];
  /** The words of the choice that picks nothing (value -1). */
  placeholder?: string;
  disabled?: boolean;
  onChange(value: number): void;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
      {props.label}
      <select
        id={id}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="h-control rounded-md border border-input bg-card px-3 text-sm"
      >
        <option value={-1}>{props.placeholder ?? 'Choose column'}</option>
        {props.options.map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
