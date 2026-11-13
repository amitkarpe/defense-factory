import { useEffect, useRef, type InputHTMLAttributes } from 'react';
import { cx } from './cx.ts';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Some, and not all: the box shows a line. */
  some?: boolean;
  /** What a screen reader says. */
  label: string;
}

/** The browser's own checkbox, in the console's colour. */
export function Checkbox({ some = false, label, className, ...rest }: CheckboxProps) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = some;
  }, [some]);
  return (
    <input
      ref={box}
      type="checkbox"
      aria-label={label}
      {...rest}
      className={cx('size-4 accent-primary disabled:opacity-60', className)}
    />
  );
}
