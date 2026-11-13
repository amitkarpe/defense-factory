// One Operations page (docs/foundation/M4.md): the old card's answer, read only, as tiles and panels.
// MOCK: the old card's sample. LIVE: the bridge's read route. The fixed commands stay on the old page until M5.
import { useEffect, useState } from 'react';
import type { Card } from '../../../../contract/operations.ts';
import type { ViewKit } from '../../kernel/module.ts';
import {
  Banner,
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
  NotCheckedIcon,
  OldIcon,
  Panel,
  Panels,
  PatchIcon,
  RestartIcon,
  SecurityIcon,
  Skeleton,
  Tile,
  Tiles,
  time,
  WaitsIcon,
  type Icon,
} from '../../kernel/ui/index.ts';
import type { CardFacts, IconName, PanelFacts, Row } from './facts.ts';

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
/** How often a page reads its card again while work runs on the old page. */
export const AGAIN_MS = 5000;
const withTime = (rows: Row[]) =>
  rows.map((r) => ({ ...r, text: [r.text, r.at ? time(r.at) : ''].filter(Boolean).join(' ') }));
const panel = (p: PanelFacts) => (
  <Panel key={p.title} title={p.title} hint={p.hint}>
    <ItemList rows={withTime(p.rows)} empty={p.empty} />
  </Panel>
);

/** The page of one card. `facts`: the card's own pure function. */
export function cardView<A>(card: Card, title: string, facts: (answer: A) => CardFacts) {
  return function CardView({ kit }: { kit: ViewKit }) {
    const [answer, setAnswer] = useState<A | null>(null),
      [error, setError] = useState('');
    // While work runs on the old page, read the card again every few seconds, so the page follows it to its end.
    // A read that fails meanwhile shows the error and reads again: the last good answer still said work runs.
    useEffect(() => {
      let alive = true;
      let following = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const again = () => {
        if (following) timer = setTimeout(read, AGAIN_MS);
      };
      const read = () =>
        kit.get<A>(`/v1/operations/${card}`).then(
          (a) => {
            if (!alive) return;
            setAnswer(a);
            setError('');
            following = facts(a).running;
            again();
          },
          (e: Error) => {
            if (!alive) return;
            setError(e.message);
            again();
          },
        );
      void read();
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [kit]);
    // A card that could not be read is an error with the server's words, never a green page.
    if (error) return <ErrorState title={`${title} could not be read`} text={error} />;
    if (!answer) return <Skeleton />;
    const from = kit.mode === 'MOCK' ? 'Sample data.' : 'From the bridge on this Mac.';
    const f = facts(answer);
    if (f.empty) return <EmptyState icon={FleetIcon} title={f.empty} text={from} />;
    const [first, second, ...rest] = f.panels;
    return (
      <>
        <Lead>
          {from} {f.summary}
        </Lead>
        {f.running && (
          <Banner tone="warn" icon={WaitsIcon}>
            Work is running on the old page.
          </Banner>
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
      </>
    );
  };
}
