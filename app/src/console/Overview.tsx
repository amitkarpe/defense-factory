// Screen 1: the one-glance overview for management. Every number is a link to the findings behind it.
import { useCustom, useList } from '@refinedev/core';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button, Card, cn } from '../ui.tsx';
import { ago, cap, num, plural, whenSgt, type Severity } from './api.ts';
import { useConsole } from './Console.tsx';
import { SEVERITIES, SEVERITY_COLOR, Skeleton } from './parts.tsx';
import { ALL_OPEN, go } from './route.ts';

interface Tile { value: number; delta: number }
interface OverviewData {
  now: string; tiles: Record<'open' | 'critical' | 'overdue' | 'due7' | 'fixed7', Tile>; trend: { day: string; opened: number; fixed: number }[];
  byModule: { module: string; severity: Severity; n: number }[]; topAccounts: { account: string; env: string; critical: number; high: number }[]; resources: number; accounts: number; findings: number;
}
interface RequestRow { [key: string]: unknown; id: string; requester: string; created_at: string; count: number; titles: string; first_finding: string }
const OPEN = 'status=open,requested', grid = (query: string) => `/findings?${query}&sort=due&order=asc`;
const TILES = [
  { id: 'open', label: 'Open findings', icon: '📋', to: ALL_OPEN, tone: '', goodWhenDown: true, unit: 'net, last 7 days' },
  { id: 'critical', label: 'Critical open', icon: '🔥', to: grid(`${OPEN}&severity=critical`), tone: 'text-crit', goodWhenDown: true, unit: 'net, last 7 days' },
  { id: 'overdue', label: 'Overdue', icon: '⏰', to: grid('due=overdue') + '&view=overdue', tone: 'text-crit', goodWhenDown: true, unit: 'became late in 7 days' },
  { id: 'due7', label: 'Due in 7 days', icon: '📅', to: grid('due=7d'), tone: 'text-warn', goodWhenDown: true, unit: '' },
  { id: 'fixed7', label: 'Fixed, last 7 days', icon: '✅', to: '/findings?status=fixed&sort=first_seen&order=desc', tone: 'text-ok', goodWhenDown: false, unit: 'vs the week before' },
] as const;
const shortDay = (iso: string) => new Date(`${iso}T00:00:00+08:00`).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
const tip = { contentStyle: { background: 'var(--surface)', border: '2px solid var(--line)', borderRadius: 12, color: 'var(--ink)' }, labelStyle: { fontWeight: 700 } };
const axis = { tickLine: false, axisLine: false, tick: { fill: 'var(--muted)', fontSize: 13 } };

function Box({ title, hint, children, className }: { title: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <Card className={cn('flex min-h-0 flex-col p-4', className)}><div className="mb-1 flex items-baseline justify-between gap-3"><h2 className="font-bold">{title}</h2>{hint && <span className="text-sm text-muted">{hint}</span>}</div>{children}</Card>;
}
const linkTo = (to: string) => ({ href: to, onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(to); } });

export function Overview() {
  const { me } = useConsole();
  const { result, query } = useCustom<OverviewData>({ url: '/overview', method: 'get', errorNotification: false });
  const waiting = useList<RequestRow>({ resource: 'requests', filters: [{ field: 'state', operator: 'eq', value: 'pending' }], pagination: { mode: 'off' }, errorNotification: false });
  const o = (result.data as Partial<OverviewData> | undefined)?.tiles ? (result.data as OverviewData) : null;
  if (query.isError) return <p role="alert" className="rounded-2xl bg-crit-bg p-4 text-crit">The overview did not load. {query.error.message} <Button size="sm" onClick={() => void query.refetch()}>Retry</Button></p>;
  if (!o) return <div className="grid h-[38rem] grid-rows-[6rem_1fr_1fr] gap-4"><Skeleton /><Skeleton /><Skeleton /></div>;
  const modules = [...new Set(o.byModule.map(r => r.module))].map(module => {
    const row: Record<string, number | string> = { module, label: cap(module), total: 0 };
    for (const r of o.byModule) if (r.module === module) { row[r.severity] = r.n; row.total = (row.total as number) + r.n; }
    return row;
  }).sort((a, b) => (b.total as number) - (a.total as number));
  const topMax = Math.max(1, ...o.topAccounts.map(a => a.critical + a.high)), requests = waiting.result.data ?? [];

  return (
    <div className="grid h-[calc(100vh-13.5rem)] min-h-[36rem] grid-rows-[auto_auto_minmax(0,1.15fr)_minmax(0,1fr)] gap-3">
      <p className="text-muted">{num(o.findings)} findings on {num(o.resources)} resources in {plural(o.accounts, 'account')} · as of {whenSgt(o.now)}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {TILES.map(t => {
          const tile = o.tiles[t.id], up = tile.delta > 0, good = up !== t.goodWhenDown;
          return (
            <a key={t.id} {...linkTo(t.to)} data-testid={`tile-${t.id}`} className="rounded-3xl border border-line bg-surface p-4 text-ink no-underline transition-colors hover:border-brand hover:bg-surface-2">
              <p className="flex items-center justify-between text-sm font-bold text-muted">{t.label}<span aria-hidden="true">{t.icon}</span></p>
              <p className={cn('tabular text-4xl font-bold', t.tone)}>{num(tile.value)}</p>
              <p className="text-sm text-muted">{tile.delta !== 0 && t.unit ? <><b className={good ? 'text-ok' : 'text-crit'}>{up ? '↗' : '↘'} {num(Math.abs(tile.delta))}</b> {t.unit}</> : 'See the list →'}</p>
            </a>
          );
        })}
      </div>
      <div className="grid min-h-0 gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Box title="Opened and fixed per day" hint="last 30 days">
          <div className="min-h-0 flex-1"><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={o.trend} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="day" {...axis} minTickGap={40} tickFormatter={shortDay} /><YAxis {...axis} width={36} />
              <Tooltip {...tip} labelFormatter={v => shortDay(String(v))} />
              <Area isAnimationActive={false} name="Opened" dataKey="opened" type="monotone" stroke="var(--warn)" fill="var(--warn)" fillOpacity={0.15} strokeWidth={2} />
              <Area isAnimationActive={false} name="Fixed" dataKey="fixed" type="monotone" stroke="var(--ok)" fill="var(--ok)" fillOpacity={0.15} strokeWidth={2} />
              <Legend itemSorter={null} iconType="square" />
            </AreaChart></ResponsiveContainer></div>
        </Box>
        <Box title="Open findings by module" hint="click a bar">
          <div className="min-h-0 flex-1"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={modules} layout="vertical" margin={{ left: 0, right: 12, top: 4, bottom: 0 }} barCategoryGap="22%">
              <CartesianGrid horizontal={false} stroke="var(--line)" /><XAxis type="number" {...axis} /><YAxis type="category" dataKey="label" {...axis} width={104} />
              <Tooltip {...tip} cursor={{ fillOpacity: 0.08 }} />
              {SEVERITIES.map(s => <Bar isAnimationActive={false} key={s} name={cap(s)} dataKey={s} stackId="a" fill={SEVERITY_COLOR[s]} className="cursor-pointer"
                onClick={(d: { payload?: { module?: string } }) => d.payload?.module && go(grid(`${OPEN}&module=${d.payload.module}&severity=${s}`))} />)}
              <Legend itemSorter={null} iconType="square" />
            </BarChart></ResponsiveContainer></div>
        </Box>
      </div>
      <div className="grid min-h-0 gap-3 lg:grid-cols-2">
        <Box title="Accounts that need attention" hint="open critical + high">
          <ul className="flex min-h-0 flex-1 flex-col justify-between">
            {o.topAccounts.map(a => <li key={a.account}><a {...linkTo(grid(`${OPEN}&account=${a.account}&severity=critical,high`))} className="grid grid-cols-[11rem_1fr_auto] items-center gap-3 rounded-xl px-2 py-0.5 text-ink no-underline hover:bg-surface-2">
              <span className="truncate font-bold">{a.account} <span className="text-xs font-normal text-muted uppercase">{a.env}</span></span>
              <span className="flex h-3 overflow-hidden rounded-full bg-surface-2" aria-hidden="true"><span className="bg-crit" style={{ width: `${(a.critical / topMax) * 100}%` }} /><span className="bg-warn" style={{ width: `${(a.high / topMax) * 100}%` }} /></span>
              <span className="tabular text-sm"><b className="text-crit">{num(a.critical)}</b> critical · <b className="text-warn">{num(a.high)}</b> high</span></a></li>)}
          </ul>
        </Box>
        <Box title="Approvals waiting" hint={<a {...linkTo('/findings?status=requested&sort=due&order=asc&view=waiting')} className="font-bold text-brand">All waiting findings</a>}>
          {requests.length === 0 ? <p className="grid flex-1 place-items-center text-muted">📭 Nothing waits for approval.</p> : (
            <ul className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden">
              {requests.slice(0, 3).map(r => {
                const mine = me?.role === 'manager' && r.requester !== me.name;
                return <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
                  <div className="min-w-0"><p className="truncate font-bold">{r.requester} · {plural(r.count, 'finding')} <span className="font-normal text-muted">· {ago(r.created_at, o.now)}</span></p><p className="truncate text-sm text-muted">{r.titles}</p></div>
                  <Button size="sm" variant={mine ? 'go' : 'outline'} onClick={() => go(`/findings/${r.first_finding}`)}>{mine ? 'Review' : 'Open'}</Button></li>;
              })}
            </ul>)}
        </Box>
      </div>
    </div>
  );
}
