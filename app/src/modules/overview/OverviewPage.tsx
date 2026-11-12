// Screen 1: the one-glance overview for management. Every number is a link to the findings behind it.
import { Link, useNavigate } from 'react-router';
import { useCustom, useList } from '@refinedev/core';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarClock, CircleCheck, Flame, Inbox, ListChecks, TimerOff } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { ago, cap, num, plural, when } from '@/kernel/format.ts';
import { useSession } from '@/kernel/session.tsx';
import type { Severity } from '@/kernel/types.ts';
import { SEVERITIES, SEVERITY_DOT } from '../findings/parts.tsx';

interface Tile { value: number; delta: number }
interface Overview {
  now: string; tiles: Record<'open' | 'critical' | 'overdue' | 'due7' | 'fixed7', Tile>;
  trend: { day: string; opened: number; fixed: number }[];
  byModule: { module: string; severity: Severity; n: number }[];
  topAccounts: { account: string; env: string; critical: number; high: number }[];
  resources: number; accounts: number; findings: number;
}
interface RequestRow { id: string; requester: string; reason: string; created_at: string; count: number; titles: string }

const OPEN = 'status=open,requested';
const grid = (query: string) => `/findings?${query}&sort=due&order=asc`;

const TILES = [
  { id: 'open', label: 'Open findings', icon: ListChecks, to: grid(OPEN) + '&view=all-open', tone: 'text-foreground', goodWhenDown: true, unit: 'net, last 7 days' },
  { id: 'critical', label: 'Critical open', icon: Flame, to: grid(`${OPEN}&severity=critical`), tone: 'text-critical', goodWhenDown: true, unit: 'net, last 7 days' },
  { id: 'overdue', label: 'Overdue', icon: TimerOff, to: grid('due=overdue') + '&view=overdue', tone: 'text-critical', goodWhenDown: true, unit: 'became late in 7 days' },
  { id: 'due7', label: 'Due in 7 days', icon: CalendarClock, to: grid('due=7d'), tone: 'text-high', goodWhenDown: true, unit: '' },
  { id: 'fixed7', label: 'Fixed, last 7 days', icon: CircleCheck, to: '/findings?status=fixed&sort=first_seen&order=desc', tone: 'text-ok', goodWhenDown: false, unit: 'vs the week before' },
] as const;

const trendConfig = { opened: { label: 'Opened', color: 'var(--high)' }, fixed: { label: 'Fixed', color: 'var(--ok)' } } satisfies ChartConfig;
const severityConfig = Object.fromEntries(SEVERITIES.map(s => [s, { label: cap(s), color: `var(--${s})` }])) satisfies ChartConfig;
const shortDay = (iso: string) => new Date(`${iso}T00:00:00+08:00`).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });

function Box({ title, hint, children, className }: { title: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('flex min-h-0 flex-col rounded-xl border bg-card p-4', className)}>
      <header className="mb-2 flex items-baseline justify-between gap-3"><h2 className="font-semibold">{title}</h2>{hint && <span className="text-sm text-muted-foreground">{hint}</span>}</header>
      {children}
    </section>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { me } = useSession();
  const { result, query } = useCustom<Overview>({ url: '/overview', method: 'get' });
  const waiting = useList<RequestRow>({ resource: 'requests', filters: [{ field: 'state', operator: 'eq', value: 'pending' }], pagination: { mode: 'off' } });
  const o = result.data as Overview | undefined;

  if (query.isError) return <div role="alert" className="grid h-full place-items-center p-10 text-center"><div className="space-y-3"><p className="text-lg font-semibold">The overview did not load</p><p className="text-muted-foreground">{query.error.message}</p><Button onClick={() => query.refetch()}>Retry</Button></div></div>;
  if (!o?.tiles) return <div className="grid h-full grid-rows-[7rem_1fr_1fr] gap-4 p-5"><div className="grid grid-cols-5 gap-4">{TILES.map(t => <Skeleton key={t.id} />)}</div><Skeleton /><Skeleton /></div>;

  const modules = [...new Set(o.byModule.map(r => r.module))].map(module => {
    const row: Record<string, number | string> = { module, label: cap(module), total: 0 };
    for (const r of o.byModule) if (r.module === module) { row[r.severity] = r.n; row.total = (row.total as number) + r.n; }
    return row;
  }).sort((a, b) => (b.total as number) - (a.total as number));
  const topMax = Math.max(1, ...o.topAccounts.map(a => a.critical + a.high));
  const requests = waiting.result.data ?? [];

  return (
    <div className="grid h-full min-h-[44rem] grid-rows-[auto_auto_minmax(0,1.15fr)_minmax(0,1fr)] gap-4 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold tracking-tight">Overview</h1>
          <p className="text-muted-foreground">{num(o.findings)} findings on {num(o.resources)} resources in {plural(o.accounts, 'account')} · as of {when(o.now)}</p></div>
      </header>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        {TILES.map(t => {
          const tile = o.tiles[t.id], up = tile.delta > 0, good = tile.delta === 0 ? null : up !== t.goodWhenDown;
          return (
            <Link key={t.id} to={t.to} data-testid={`tile-${t.id}`} className="group rounded-xl border bg-card p-4 transition hover:border-primary hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              <p className="flex items-center justify-between text-sm font-medium text-muted-foreground">{t.label}<t.icon className={cn('size-4', t.tone)} /></p>
              <p className={cn('tabular mt-1 text-4xl font-bold tracking-tight', t.tone)}>{num(tile.value)}</p>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                {tile.delta !== 0 && t.unit ? <><span className={cn('inline-flex items-center font-semibold', good ? 'text-ok' : 'text-critical')}>{up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}{num(Math.abs(tile.delta))}</span>{t.unit}</>
                  : <span className="inline-flex items-center gap-1 group-hover:text-primary">See the list<ArrowRight className="size-3.5" /></span>}
              </p>
            </Link>
          );
        })}
      </div>

      <div className="grid min-h-0 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Box title="Opened and fixed per day" hint="last 30 days">
          <ChartContainer config={trendConfig} className="aspect-auto min-h-0 w-full flex-1">
            <AreaChart data={o.trend} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={40} tickFormatter={shortDay} />
              <YAxis tickLine={false} axisLine={false} width={32} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={v => shortDay(String(v))} />} />
              <Area isAnimationActive={false} dataKey="opened" type="monotone" stroke="var(--color-opened)" fill="var(--color-opened)" fillOpacity={0.15} strokeWidth={2} />
              <Area isAnimationActive={false} dataKey="fixed" type="monotone" stroke="var(--color-fixed)" fill="var(--color-fixed)" fillOpacity={0.15} strokeWidth={2} />
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
            </AreaChart>
          </ChartContainer>
        </Box>
        <Box title="Open findings by module" hint="click a bar">
          <ChartContainer config={severityConfig} className="aspect-auto min-h-0 w-full flex-1">
            <BarChart data={modules} layout="vertical" margin={{ left: 0, right: 12, top: 4, bottom: 0 }} barCategoryGap="22%">
              <CartesianGrid horizontal={false} />
              <XAxis type="number" tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} width={92} />
              <ChartTooltip cursor={{ fillOpacity: 0.08 }} content={<ChartTooltipContent />} />
              {SEVERITIES.map((s, i) => <Bar isAnimationActive={false} key={s} dataKey={s} stackId="a" fill={`var(--color-${s})`} radius={i === 0 ? [4, 0, 0, 4] : i === SEVERITIES.length - 1 ? [0, 4, 4, 0] : 0} className="cursor-pointer"
                onClick={(d: { payload?: { module?: string } }) => d.payload?.module && navigate(grid(`${OPEN}&module=${d.payload.module}&severity=${s}`))} />)}
              <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
            </BarChart>
          </ChartContainer>
        </Box>
      </div>

      <div className="grid min-h-0 gap-4 lg:grid-cols-2">
        <Box title="Accounts that need attention" hint="open critical + high">
          <ul className="flex min-h-0 flex-1 flex-col justify-between">
            {o.topAccounts.map(a => (
              <li key={a.account}><Link to={grid(`${OPEN}&account=${a.account}&severity=critical,high`)} className="group grid grid-cols-[11rem_1fr_auto] items-center gap-3 rounded-md px-2 py-1 hover:bg-muted">
                <span className="truncate font-medium">{a.account}<span className="ml-2 text-xs text-muted-foreground uppercase">{a.env}</span></span>
                <span className="flex h-3 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className={SEVERITY_DOT.critical} style={{ width: `${(a.critical / topMax) * 100}%` }} /><span className={SEVERITY_DOT.high} style={{ width: `${(a.high / topMax) * 100}%` }} /></span>
                <span className="tabular w-36 text-right text-sm"><b className="text-critical">{num(a.critical)}</b> critical · <b className="text-high">{num(a.high)}</b> high</span>
              </Link></li>
            ))}
          </ul>
        </Box>
        <Box title="Approvals waiting" hint={<Link className="font-medium text-primary hover:underline" to="/requests">All requests</Link>}>
          {requests.length === 0 ? (
            <div className="grid flex-1 place-items-center text-center text-muted-foreground"><div><Inbox className="mx-auto mb-1 size-7" />Nothing waits for approval.</div></div>
          ) : (
            <ul className="min-h-0 flex-1 space-y-1 overflow-auto">
              {requests.slice(0, 4).map(r => (
                <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted">
                  <div className="min-w-0"><p className="truncate font-medium">{r.requester} · {plural(r.count, 'finding')} <span className="font-normal text-muted-foreground">· {ago(r.created_at, o.now)}</span></p>
                    <p className="truncate text-sm text-muted-foreground">{r.titles}</p></div>
                  <Button size="sm" variant={me.role === 'manager' && r.requester !== me.name ? 'default' : 'outline'} onClick={() => navigate(`/requests?state=all&open=${r.id}`)}>{me.role === 'manager' && r.requester !== me.name ? 'Review' : 'Open'}</Button>
                </li>
              ))}
            </ul>
          )}
        </Box>
      </div>
    </div>
  );
}
