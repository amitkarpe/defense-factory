// The parts of a dashboard page (the Overview): number tiles, panels, a trend chart and bar lists.
// A module gives data only; the look is here. The charts are plain SVG and HTML: no chart package.
import { Children, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge, type Tone } from './badge.tsx';
import { Button } from './button.tsx';
import { Checkbox } from './checkbox.tsx';
import { cx } from './cx.ts';
import { count } from './format.ts';
import { DownRightIcon, NextIcon, UpRightIcon, type Icon } from './icons.ts';

const TEXT: Record<Tone, string> = {
  plain: 'text-foreground',
  info: 'text-primary',
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
};

/** One line under the page's title. */
export function Lead(props: { children: ReactNode }) {
  return <p className="-mt-2 mb-4 text-muted-foreground md:-mt-3">{props.children}</p>;
}

/** Goal G (#545): short lines under the lead (how old the evidence is, what is not assessed). */
export function LeadNote(props: { lines: string[] }) {
  return (
    <div className="mb-4 space-y-1 text-sm text-muted-foreground" data-testid="call-note">
      {props.lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/** A row of buttons under the lead: the page's commands (M5). */
export function Actions(props: { children: ReactNode }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2">{props.children}</div>;
}

/** A row of number tiles. */
export function Tiles(props: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">{props.children}</div>;
}

/**
 * One number, with what it is and where it leads. `change`: against the week before; `better` says which way is
 * good, so the arrow is green or red. Without a change the tile says "See the list".
 */
export function Tile(props: {
  label: string;
  value: string;
  icon: Icon;
  tone?: Tone;
  /** Where it leads. Without it the tile is a fact on its own page, and `note` says what it means. */
  to?: string;
  change?: { by: number; better: 'up' | 'down'; text: string };
  note?: string;
}) {
  const Mark = props.icon;
  const tone = props.tone ?? 'plain';
  const by = props.change?.by ?? 0;
  const good = by === 0 ? null : by > 0 === (props.change?.better === 'up');
  const Arrow = by > 0 ? UpRightIcon : DownRightIcon;
  const body = (
    <>
      <span className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        {props.label}
        <Mark aria-hidden className={cx('size-4 shrink-0', TEXT[tone])} />
      </span>
      <span className={cx('tabular text-3xl font-bold tracking-tight md:text-4xl', TEXT[tone])}>
        {props.value}
      </span>
      <span className="flex items-center gap-1 text-sm text-muted-foreground">
        {props.change && by !== 0 ? (
          <>
            <span className={cx('inline-flex items-center font-semibold', good ? 'text-ok' : 'text-danger')}>
              <Arrow aria-hidden className="size-4" />
              {count(Math.abs(by))}
            </span>
            {props.change.text}
          </>
        ) : props.note ? (
          props.note
        ) : (
          <span className="inline-flex items-center gap-1 group-hover:text-primary">
            See the list
            <NextIcon aria-hidden className="size-3.5" />
          </span>
        )}
      </span>
    </>
  );
  const box = 'group flex flex-col gap-1 rounded-xl border bg-card p-4';
  // `data-fact` names the tile for the tests (the lab specs read one card's own number, as the old page's test ids did).
  return props.to ? (
    <Link
      to={props.to}
      data-fact={props.label}
      className={cx(
        box,
        'transition hover:border-primary hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
      )}
    >
      {body}
    </Link>
  ) : (
    <div data-fact={props.label} className={box}>
      {body}
    </div>
  );
}

/** Panels side by side on a wide screen (one panel takes the full width). `wide`: the first one takes more room. */
export function Panels(props: { children: ReactNode; wide?: boolean }) {
  const two = Children.count(props.children) > 1;
  return (
    <div
      className={cx('mb-4 grid gap-4', two && (props.wide ? 'lg:grid-cols-[1.4fr_1fr]' : 'lg:grid-cols-2'))}
    >
      {props.children}
    </div>
  );
}

/** One step of the Start here page: the whole card is the link. `icon` is an emoji, `count` a live line (empty while it loads),
 * `tip` the words on hover. */
export function StepCard(props: {
  to: string;
  icon: string;
  title: string;
  text: string;
  tip: string;
  count?: string;
}) {
  return (
    <Link
      to={props.to}
      title={props.tip}
      data-part="start-card"
      className="group flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 transition hover:border-primary hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex items-center gap-3">
        <span aria-hidden className="text-2xl leading-none">
          {props.icon}
        </span>
        <span className="font-semibold group-hover:text-primary">{props.title}</span>
      </span>
      <span className="text-sm">{props.text}</span>
      <span data-part="start-count" className="min-h-5 text-sm font-medium text-primary">
        {props.count ?? ''}
      </span>
    </Link>
  );
}

/** A titled box. `hint`: a few words, or a link, on the right of the title. */
export function Panel(props: {
  title: string;
  hint?: string;
  link?: { to: string; text: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={props.title} className="flex min-w-0 flex-col rounded-xl border bg-card p-4">
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">{props.title}</h2>
        {props.link ? (
          <Link to={props.link.to} className="text-sm font-medium text-primary hover:underline">
            {props.link.text}
          </Link>
        ) : (
          props.hint && <span className="text-sm text-muted-foreground">{props.hint}</span>
        )}
      </header>
      {props.children}
    </section>
  );
}

const SERIES = ['var(--chart-1)', 'var(--chart-2)'] as const;

/** Two lines over time, with their area. `days` are ISO dates; each point has the two values. */
export function TrendChart(props: {
  points: readonly { day: string; values: readonly [number, number] }[];
  names: readonly [string, string];
}) {
  const W = 600;
  const H = 200;
  const top = Math.max(1, ...props.points.flatMap((p) => p.values));
  const step = niceStep(top);
  const max = Math.ceil(top / step) * step;
  const x = (i: number) => (props.points.length < 2 ? 0 : (i / (props.points.length - 1)) * W);
  const y = (v: number) => H - (v / max) * H;
  const line = (s: 0 | 1) => props.points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.values[s])}`).join('');
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const day = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
  const labels = props.points.filter((_, i) => i % 7 === 0 || i === props.points.length - 1);
  return (
    <figure className="flex flex-col gap-2">
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <div className="flex h-56 flex-col-reverse justify-between text-right text-xs text-muted-foreground tabular">
          {ticks.map((t) => (
            <span key={t} className="-my-2 leading-4">
              {count(t)}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-56 w-full overflow-visible"
          role="img"
          aria-label={`${props.names[0]} and ${props.names[1]} per day`}
        >
          {ticks.map((t) => (
            <line
              key={t}
              x1={0}
              x2={W}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--border)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {([0, 1] as const).map((s) => (
            <g key={s}>
              <path d={`${line(s)}L${W},${H}L0,${H}Z`} fill={SERIES[s]} fillOpacity={0.14} />
              <path
                d={line(s)}
                fill="none"
                stroke={SERIES[s]}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </g>
          ))}
        </svg>
        <span />
        <div className="flex justify-between text-xs text-muted-foreground">
          {labels.map((p) => (
            <span key={p.day}>{day(p.day)}</span>
          ))}
        </div>
      </div>
      <figcaption className="flex justify-center gap-4 text-sm">
        {props.names.map((name, s) => (
          <span key={name} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm" style={{ background: SERIES[s] }} />
            {name}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** A step for the scale: 1, 2 or 5 times a power of ten, about four steps to the top. */
function niceStep(top: number): number {
  const rough = top / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? power * 10;
}

/** Bars across, the longest first. A bar with `to` is a link. `empty`: what to say when there is no row. */
export function BarList(props: {
  rows: readonly { label: string; value: number; to?: string }[];
  empty?: string;
}) {
  if (!props.rows.length) return <p className="py-6 text-center text-muted-foreground">{props.empty}</p>;
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-1">
      {props.rows.map((r) => {
        const body = (
          <>
            <span className="truncate text-sm">{r.label}</span>
            <span className="h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${(r.value / max) * 100}%` }}
              />
            </span>
            <span className="tabular text-right text-sm font-semibold">{count(r.value)}</span>
          </>
        );
        const row = 'grid grid-cols-[10rem_1fr_3.5rem] items-center gap-3 rounded-md px-2 py-1';
        return (
          <li key={r.label}>
            {r.to ? (
              <Link to={r.to} className={cx(row, 'hover:bg-muted')}>
                {body}
              </Link>
            ) : (
              <span className={row}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Progress toward a goal, one row each: a name, a state, a bar and "6 of 5". */
export function MeterList(props: {
  rows: readonly {
    id: string;
    label: string;
    badge: string;
    tone: Tone;
    value: number;
    of: number;
    to: string;
  }[];
}) {
  return (
    <ul className="flex flex-col gap-1">
      {props.rows.map((r) => (
        <li key={r.id}>
          {/* On a phone the badge takes the room it needs and the name wraps, so no name is cut (#284). */}
          <Link
            to={r.to}
            className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-md px-2 py-1.5 hover:bg-muted md:grid-cols-[1fr_12rem]"
          >
            <span className="min-w-0 font-medium md:truncate">{r.label}</span>
            <span className="justify-self-end">
              <Badge tone={r.tone}>{r.badge}</Badge>
            </span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className={cx('block h-full rounded-full', r.tone === 'ok' ? 'bg-ok' : 'bg-primary')}
                style={{ width: `${Math.min(1, r.value / Math.max(1, r.of)) * 100}%` }}
              />
            </span>
            <span className="tabular text-right text-sm text-muted-foreground">
              {Math.min(r.value, r.of)} of {r.of}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** A short list of things, each with one line under it. A row with `to` is a link; `badge` is its state; `tick` is a
 * box for a person to choose that row (row 41). */
export function ItemList(props: {
  rows: readonly {
    id: string;
    title: string;
    text: string;
    to?: string;
    badge?: { text: string; tone: Tone };
    tick?: { label: string; checked: boolean; onChange(next: boolean): void };
    /** A small button under the row (Goal F, M6: "Explain"). `label` is what a screen reader says. */
    act?: { text: string; label: string; onClick(): void };
  }[];
  empty: string;
}) {
  if (!props.rows.length) return <p className="py-6 text-center text-muted-foreground">{props.empty}</p>;
  return (
    <ul className="flex flex-col gap-1">
      {props.rows.map((r) => {
        const body = (
          <>
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                {r.tick && (
                  <Checkbox
                    label={r.tick.label}
                    checked={r.tick.checked}
                    onChange={(event) => r.tick!.onChange(event.target.checked)}
                  />
                )}
                <span className="min-w-0 font-medium md:truncate">{r.title}</span>
              </span>
              {r.badge && <Badge tone={r.badge.tone}>{r.badge.text}</Badge>}
            </span>
            <span className="line-clamp-2 text-sm text-muted-foreground">{r.text}</span>
          </>
        );
        const row = 'flex flex-col rounded-md px-2 py-1.5';
        return (
          <li key={r.id}>
            {r.to ? (
              <Link to={r.to} className={cx(row, 'hover:bg-muted')}>
                {body}
              </Link>
            ) : (
              <div className={row}>
                {body}
                {r.act && (
                  <span className="mt-1">
                    <Button look="quiet" label={r.act.label} data-part="row-act" onClick={r.act.onClick}>
                      {r.act.text}
                    </Button>
                  </span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
