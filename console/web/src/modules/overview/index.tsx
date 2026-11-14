// The Overview: the console's home page. One answer from the server (/v1/overview/summary), drawn with the
// dashboard parts of kernel/ui. Every number leads to the list behind it.
import { useEffect, useState } from 'react';
import type { LabNow, Overview } from '../../../../contract/overview.ts';
import type { PageModule, ViewKit } from '../../kernel/module.ts';
import {
  BarList,
  CleanIcon,
  count,
  DeclinedIcon,
  ErrorState,
  FixIcon,
  ItemList,
  Lead,
  MeterList,
  NoticeIcon,
  OverviewIcon,
  Panel,
  Panels,
  Skeleton,
  Tile,
  Tiles,
  time,
  TrendChart,
  WaitsIcon,
} from '../../kernel/ui/index.ts';

const audit = (kinds: string) => `/audit?kind=${encodeURIComponent(kinds)}`;
const week = (t: { value: number; before: number }) => ({
  by: t.value - t.before,
  text: 'vs the week before',
});

const STEP_TONES = { running: 'warn', done: 'ok', failed: 'danger' } as const;

/** LIVE (M5 slice 6): the bridge's health and the AI agent's recent steps, read again every 10 seconds. */
function LabPanel({ kit }: { kit: ViewKit }) {
  const [lab, setLab] = useState<LabNow | null>(null);
  useEffect(() => {
    let current = true;
    const load = () =>
      kit.get<LabNow>('/v1/overview/lab').then(
        (l) => current && setLab(l),
        () => undefined,
      );
    void load();
    const timer = setInterval(() => void load(), 10_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [kit]);
  if (!lab) return null;
  const h = lab.health;
  return (
    <Panels>
      <Panel title="The lab" hint={h ? `${h.region} · ${h.role || 'no role'}` : lab.words}>
        <ItemList
          empty={lab.words || 'The bridge answers.'}
          rows={
            h
              ? [
                  { id: 'sent', title: 'Commands sent', text: String(h.commandsSent) },
                  {
                    id: 'approval',
                    title: 'Approval',
                    text: [h.approval, h.approver].filter(Boolean).join(' · '),
                  },
                ]
              : []
          }
        />
      </Panel>
      <Panel title="The AI agent" hint="its recent steps">
        <ItemList
          empty="No step yet."
          rows={lab.steps
            .slice(-6)
            .reverse()
            .map((st, i) => ({
              id: `${i}`,
              title: `${st.step} · ${st.what}`,
              text: [st.seconds === null ? '' : `${st.seconds} s`, st.note].filter(Boolean).join(' · '),
              badge: { text: st.state, tone: STEP_TONES[st.state] },
            }))}
        />
      </Panel>
    </Panels>
  );
}

function OverviewView({ kit }: { kit: ViewKit }) {
  const [answer, setAnswer] = useState<Overview | null>(null),
    [error, setError] = useState('');
  // Asked again every minute: in LIVE the days and the clean record move with the clock, also with no new line.
  useEffect(() => {
    let current = true;
    const load = () =>
      kit.get<Overview>('/v1/overview/summary').then(
        (o) => {
          if (!current) return;
          setAnswer(o);
          setError('');
        },
        (e: Error) => current && setError(e.message),
      );
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [kit]);
  if (error && !answer) return <ErrorState title="The overview did not load" text={error} />;
  if (!answer) return <Skeleton />;
  const o = answer;
  return (
    <>
      <Lead>
        {count(o.lines)} log lines · {count(o.people)} people ·{' '}
        {o.asOf ? `as of ${time(o.asOf)}` : 'no line yet'}
      </Lead>
      <Tiles>
        <Tile
          label="Notices read, 7 days"
          value={count(o.tiles.read.value)}
          icon={NoticeIcon}
          tone="info"
          to={audit('drop')}
          change={{ ...week(o.tiles.read), better: 'down' }}
        />
        <Tile
          label="Fix runs, 7 days"
          value={count(o.tiles.runs.value)}
          icon={FixIcon}
          tone="ok"
          to={audit('approved,patched')}
          change={{ ...week(o.tiles.runs), better: 'up' }}
        />
        <Tile
          label="Declined, 7 days"
          value={count(o.tiles.declined.value)}
          icon={DeclinedIcon}
          tone="warn"
          to={audit('declined')}
          change={{ ...week(o.tiles.declined), better: 'down' }}
        />
        <Tile
          label="Clean records"
          value={`${o.tiles.clean.value} of ${o.tiles.clean.of}`}
          icon={CleanIcon}
          tone="ok"
          to="/automation"
          note="fix types that may run alone"
        />
        <Tile
          label="Waits for a person"
          value={count(o.tiles.person.value)}
          icon={WaitsIcon}
          tone={o.tiles.person.value ? 'danger' : 'plain'}
          to={`/notice?state=${encodeURIComponent('A person reads it')}`}
        />
      </Tiles>
      <Panels wide>
        <Panel title="Notices read and fix runs per day" hint="last 30 days">
          <TrendChart
            names={['Notices read', 'Fix runs']}
            points={o.trend.map((p) => ({ day: p.day, values: [p.read, p.runs] as const }))}
          />
        </Panel>
        <Panel title="Log lines by kind" hint="last 30 days · click a bar">
          <BarList rows={o.byKind.map((k) => ({ label: k.label, value: k.n, to: audit(k.kind) }))} />
        </Panel>
      </Panels>
      <Panels>
        <Panel title="Accounts that need attention" hint="Estate · resources that need a fix">
          <BarList
            empty="The Estate has sample data only; nothing to show here."
            rows={o.accounts.map((a) => ({
              label: a.account,
              value: a.n,
              to: `/estate?account=${encodeURIComponent(a.account)}&finding=${encodeURIComponent('Needs fix')}`,
            }))}
          />
        </Panel>
        <Panel title="Notices that wait for a person" link={{ to: '/notice', text: 'All notices' }}>
          <ItemList
            empty="Nothing waits for a person."
            rows={o.waiting.slice(0, 5).map((w) => ({
              id: w.id,
              title: w.id,
              text: w.why,
              to: `/notice?q=${encodeURIComponent(w.id)}`,
            }))}
          />
        </Panel>
      </Panels>
      <Panels>
        <Panel
          title="Fix types on the way to a clean record"
          link={{ to: '/automation', text: 'Automation' }}
        >
          <MeterList
            rows={o.types.map((t) => ({
              id: t.id,
              label: t.name,
              badge: t.stateText,
              tone:
                t.state === 'promoted' || t.state === 'ready' ? 'ok' : t.state === 'never' ? 'plain' : 'info',
              value: t.streak,
              of: t.needed,
              to: '/automation',
            }))}
          />
        </Panel>
      </Panels>
      {kit.mode === 'LIVE' && <LabPanel kit={kit} />}
    </>
  );
}

export const overviewPages: PageModule = {
  id: 'overview',
  pages: [
    {
      kind: 'view',
      group: 'main',
      path: '/overview',
      title: 'Overview',
      icon: OverviewIcon,
      View: OverviewView,
    },
  ],
};
