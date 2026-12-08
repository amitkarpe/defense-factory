// One Operations page (docs/foundation/M4.md): the old card's answer as tiles and panels.
// MOCK: the old card's sample. LIVE: the bridge's read route. M5: the card's fixed commands, as buttons; a change
// waits for a second person in Approvals, and the page follows the job it started.
import { useEffect, useState } from 'react';
import { ExplainRow } from './ExplainRow.tsx';
import type { Card } from '../../../../contract/operations.ts';
import { CALL_WORDS, type Call } from '../../../../../app/src/core/call.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  Actions,
  Banner,
  Button,
  CleanIcon,
  ContainerIcon,
  CostIcon,
  DueIcon,
  EmptyState,
  ErrorState,
  FixIcon,
  FunctionIcon,
  FleetIcon,
  ImageIcon,
  ItemList,
  Lead,
  LeadNote,
  NotCheckedIcon,
  OldIcon,
  Panel,
  Panels,
  PatchIcon,
  RestartIcon,
  SecurityIcon,
  say,
  Tile,
  Tiles,
  time,
  WaitsIcon,
  type Icon,
} from '../../kernel/ui/index.ts';
import {
  confirmed,
  type Answered,
  type CardCommand,
  type CardFacts,
  type IconName,
  type PanelFacts,
  type Row,
} from './facts.ts';

const ICONS: Record<IconName, Icon> = {
  servers: FleetIcon,
  patch: PatchIcon,
  restart: RestartIcon,
  due: DueIcon,
  image: ImageIcon,
  old: OldIcon,
  security: SecurityIcon,
  fix: FixIcon,
  clean: CleanIcon,
  cost: CostIcon,
  container: ContainerIcon,
  fn: FunctionIcon,
  notChecked: NotCheckedIcon,
};
/** The order of the call filter buttons: the most urgent first. */
const CALL_ORDER: Call[] = ['patch-now', 'investigate', 'plan', 'defer', 'no-fix'];
/** How often a page reads its card again while work runs on the old page. */
export const AGAIN_MS = 5000;
const withTime = (rows: Row[]) =>
  rows.map((r) => ({ ...r, text: [r.text, r.at ? time(r.at) : ''].filter(Boolean).join(' ') }));

interface CardOptions<A> {
  /** `chosen`: the rows the person ticked on the page now (row 41), or the card's own ticks before any tick. */
  commands?(answer: A, chosen: ReadonlySet<string>): CardCommand[];
  /** The job that runs now. The page reads it while it runs, as the old card did, so the work moves on. */
  job?(answer: A): string | undefined;
  /** The action the ticked rows are asked for (row 41): a person who may not ask sees no tick box. */
  ask?: string;
  /** Goal I and P: more reads of the console, given to the page's facts (deferrals, owners), in this order. A read that fails is no answer, not an error. */
  also?: readonly string[];
}

/** The page of one card. `facts`: the card's own pure function. */
export function cardView<A>(
  card: Card,
  title: string,
  facts: (answer: A, extra?: unknown) => CardFacts,
  options: CardOptions<A> = {},
) {
  return function CardView({ kit }: { kit: ViewKit }) {
    const [answer, setAnswer] = useState<A | null>(null),
      [extra, setExtra] = useState<unknown>(null),
      [error, setError] = useState(''),
      [busy, setBusy] = useState(''),
      [asked, setAsked] = useState(0),
      // The fixes a person ticked on this page (row 41). Empty: every row is as the card shows it, also after a reload.
      [on, setOn] = useState<Record<string, boolean>>({}),
      // The row whose Explain drawer is open (Goal F, M6): the clicked row itself. Two rows may share an id (two versions of one package).
      [explaining, setExplaining] = useState<Row | null>(null),
      // Goal G (#545): show only the rows of one call. Rows with no call are never hidden.
      [callFilter, setCallFilter] = useState<Call | 'all' | 'deferred' | 'reopened' | 'needs-review'>('all');
    // While work runs on the old page, read the card again every few seconds, so the page follows it to its end.
    // A read that fails meanwhile shows the error and reads again: the last good answer still said work runs.
    useEffect(() => {
      let alive = true;
      let following = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let job: string | undefined;
      const again = () => {
        if (following) timer = setTimeout(read, AGAIN_MS);
      };
      const read = async () => {
        if (job) {
          // A job that ended with an error: the card alone shows only the last good check, so say the bridge's words.
          const ended = await kit
            .get<{ error?: unknown }>(`/v1/operations/${card}/jobs/${job}`)
            .catch(() => undefined);
          if (alive && typeof ended?.error === 'string' && ended.error)
            say(`The work did not complete: ${ended.error}`, 'danger');
        }
        const more = options.also
          ? await Promise.all(options.also.map((path) => kit.get<unknown>(path).catch(() => null)))
          : null;
        return kit.get<A>(`/v1/operations/${card}`).then(
          (a) => {
            if (!alive) return;
            setAnswer(a);
            setExtra(more);
            setError('');
            following = facts(a, more).running;
            job = following ? options.job?.(a) : undefined;
            again();
          },
          (e: Error) => {
            if (!alive) return;
            setError(e.message);
            again();
          },
        );
      };
      void read();
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [kit, asked]);
    // A card that could not be read is an error with the server's words, never a green page.
    if (error) return <ErrorState title={`${title} could not be read`} text={error} />;
    // While the card is read, the page says so in one plain line, as the console's other pages do, and is never blank.
    if (!answer)
      return (
        <div role="status">
          <Lead>Loading</Lead>
        </div>
      );
    const from = kit.mode === 'MOCK' ? 'Sample data.' : 'From the bridge on this Mac.';
    const f = facts(answer, extra);
    if (f.empty) return <EmptyState icon={FleetIcon} title={f.empty} text={from} />;
    // The rows a person may tick: only where the page asks for a change, and only for a person who may ask for it.
    const ticks = !!options.ask && kit.may(options.ask);
    const tickOf = (r: Row) => (ticks && r.ticked !== undefined ? (on[r.id] ?? r.ticked) : undefined);
    const chosen = new Set(
      f.panels
        .flatMap((p) => p.rows)
        .filter((r) => tickOf(r) === true)
        .map((r) => r.id),
    );
    const panel = (p: PanelFacts) => (
      <Panel key={p.title} title={p.title} hint={p.hint}>
        <ItemList
          rows={withTime(
            p.rows.filter((r) => {
              // A row with its own verdict is filtered by it, also when it has no call.
              if (callFilter === 'needs-review' && r.review) return r.review.verdict === 'needs-review';
              if (callFilter === 'all' || !(r.call ?? r.follows)) return true;
              if (callFilter === 'needs-review') return false;
              if (callFilter === 'deferred' || callFilter === 'reopened')
                return r.deferState === (callFilter === 'deferred' ? 'standing' : 'reopened');
              return (r.call ?? r.follows) === callFilter;
            }),
          ).map((r) => ({
            ...r,
            ...(r.explain
              ? {
                  act: {
                    text: 'Explain',
                    label: `Explain ${r.title}`,
                    onClick: () => setExplaining(r),
                  },
                }
              : {}),
            ...(tickOf(r) === undefined
              ? {}
              : {
                  tick: {
                    label: r.title,
                    checked: tickOf(r)!,
                    onChange: (next: boolean) => setOn((was) => ({ ...was, [r.id]: next })),
                  },
                }),
          }))}
          empty={p.empty}
        />
      </Panel>
    );
    // Goal G (#545): the rows that carry a call are counted for the filter buttons.
    const called = f.panels.flatMap((p) => p.rows).filter((r) => r.call);
    const reviewed = f.panels.flatMap((p) => p.rows).filter((r) => r.review);
    const callCounts = called.length
      ? ({
          all: called.length,
          ...Object.fromEntries(CALL_ORDER.map((c) => [c, called.filter((r) => r.call === c).length])),
        } as Record<Call | 'all', number>)
      : null;
    const [first, second, ...rest] = f.panels;
    const commands = (options.commands?.(answer, chosen) ?? []).filter((c) => kit.may(c.action));
    const run = async (c: CardCommand) => {
      setBusy(c.id);
      try {
        const answer = await kit.post<Answered>(`/v1/operations/commands/${c.action.split('.')[1]}`, {
          input: c.input,
        });
        say(confirmed(answer, c.said, c.ends), 'ok');
        setAsked((n) => n + 1);
      } catch (e) {
        say((e as Error).message, 'danger');
      } finally {
        setBusy('');
      }
    };
    return (
      <>
        <Lead>
          {from} {f.summary}
        </Lead>
        {f.callNote && <LeadNote lines={f.callNote} />}
        {callCounts && (
          <Actions>
            {(['all', ...CALL_ORDER] as const)
              .filter((c) => c !== 'no-fix' || callCounts['no-fix'] > 0) // Goal H: a button for "No fix yet: watch" only when a row has it
              .map((c) => (
                <Button
                  key={c}
                  look={callFilter === c ? 'primary' : 'plain'}
                  aria-pressed={callFilter === c}
                  data-call-filter={c}
                  onClick={() => setCallFilter(c)}
                >
                  {c === 'all' ? `All ${callCounts.all}` : `${CALL_WORDS[c]} ${callCounts[c]}`}
                </Button>
              ))}
            {reviewed.length > 0 && (
              <Button
                look={callFilter === 'needs-review' ? 'primary' : 'plain'}
                aria-pressed={callFilter === 'needs-review'}
                data-call-filter="needs-review"
                onClick={() => setCallFilter('needs-review')}
              >
                {`Needs review ${reviewed.filter((r) => r.review!.verdict === 'needs-review').length}`}
              </Button>
            )}
            {(['deferred', 'reopened'] as const)
              .filter((d) =>
                called.some((r) => r.deferState === (d === 'deferred' ? 'standing' : 'reopened')),
              )
              .map((d) => (
                <Button
                  key={d}
                  look={callFilter === d ? 'primary' : 'plain'}
                  aria-pressed={callFilter === d}
                  data-call-filter={d}
                  onClick={() => setCallFilter(d)}
                >
                  {`${d === 'deferred' ? 'Deferred' : 'Reopened'} ${called.filter((r) => r.deferState === (d === 'deferred' ? 'standing' : 'reopened')).length}`}
                </Button>
              ))}
          </Actions>
        )}
        {f.running && (
          <Banner tone="warn" icon={WaitsIcon}>
            Work is running. This page follows it to its end.
          </Banner>
        )}
        {commands.length > 0 && !f.running && (
          <Actions>
            {commands.map((c) => (
              <Button
                key={c.id}
                look="primary"
                disabled={busy !== '' || c.disabled}
                data-action={c.id}
                onClick={() => void run(c)}
              >
                {c.title}
              </Button>
            ))}
          </Actions>
        )}
        <Tiles>
          {f.tiles.map((t) => (
            <Tile
              key={t.id}
              label={t.label}
              value={t.value}
              tone={t.tone}
              icon={ICONS[t.icon]}
              note={t.at ? `${t.note} ${time(t.at)}` : t.note}
            />
          ))}
        </Tiles>
        {first && (
          <Panels wide>
            {panel(first)}
            {second && panel(second)}
          </Panels>
        )}
        {rest.map((p) => (
          <Panels key={p.title}>{panel(p)}</Panels>
        ))}
        {explaining?.explain && (
          <ExplainRow
            key={explaining.title}
            title={explaining.title}
            row={explaining.explain}
            kit={kit}
            {...(explaining.defer ? { defer: explaining.defer } : {})}
            {...(explaining.listen ? { listen: explaining.listen } : {})}
            {...(explaining.review ? { review: explaining.review } : {})}
            {...(explaining.seen === undefined ? {} : { seen: explaining.seen })}
            onPicked={() => setAsked((n) => n + 1)}
            onChanged={() => {
              setExplaining(null);
              setAsked((n) => n + 1);
            }}
            onClose={() => setExplaining(null)}
          />
        )}
      </>
    );
  };
}
