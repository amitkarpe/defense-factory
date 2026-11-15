import type { ReactNode } from 'react';
import { cx } from './cx.ts';

/** A short list of plain lines. A line with `problem` is marked and says so in `data-problem`. */
export function Lines(props: {
  label: string;
  lines: readonly { id: string; text: ReactNode; problem?: boolean; part?: string }[];
}) {
  return (
    <ul aria-label={props.label} className="mt-2 grid gap-1 text-sm">
      {props.lines.map((l) => (
        <li
          key={l.id}
          data-part={l.part}
          data-problem={l.problem === undefined ? undefined : String(l.problem)}
          className={cx(l.problem && 'font-medium text-warn')}
        >
          {l.text}
        </li>
      ))}
    </ul>
  );
}

/** A title that opens to show more: the details are there, not in the way. */
export function More(props: { part: string; title: string; children: ReactNode }) {
  return (
    <details data-part={props.part} className="text-sm">
      <summary className="cursor-pointer font-semibold">{props.title}</summary>
      {props.children}
    </details>
  );
}

/** A link to a page outside the console. It opens in a new tab and sends nothing back. */
export function OutLink(props: { href: string; children: ReactNode }) {
  return (
    <a className="underline" target="_blank" rel="noopener noreferrer" href={props.href}>
      {props.children}
    </a>
  );
}

/** A link to another page of this console, such as one row's reply. `part` names it for the tests. */
export function PageLink(props: { href: string; children: ReactNode; part?: string }) {
  return (
    <a className="underline" data-part={props.part} href={props.href}>
      {props.children}
    </a>
  );
}
