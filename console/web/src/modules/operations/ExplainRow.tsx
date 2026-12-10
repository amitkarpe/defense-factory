// Goal F, M6 (#467): the drawer of one Patching row (a scanner finding or a fleet row). It always shows the plain reading made from
// the row's own fields ("Not the AI"). In LIVE, a person who may ask also gets "Ask AI": the page sends the row's fixed facts
// to the console server, which asks the bridge, which asks the reader. The console makes no AWS call (ADR 0007).
import { useState } from 'react';
import type { AiExplanation } from '../../../../contract/explain.ts';
import type { ExplainableRow } from '../../../../contract/explainrows.ts';
import type { ViewKit } from '../../kernel/module.ts';
import type { RowReview } from '../../../../contract/review.ts';
import type { Decided } from '../../../../contract/decided.ts';
import { AiPanel, Drawer, ReadingPanel, ReviewList, SeenBefore } from '../../kernel/ui/index.ts';
import { DeferPanel } from './DeferPanel.tsx';
import { askedCves, LibraryPanel } from './LibraryPanel.tsx';
import { ListenPanel } from './ListenPanel.tsx';
import { ShieldPanel, shieldable } from './ShieldPanel.tsx';
import { noteSaver } from './api.ts';
import { confirmed, type Answered, type RowDefer } from './facts.ts';

export function ExplainRow({
  title,
  row,
  kit,
  defer,
  listen,
  review,
  seen,
  onPicked,
  onChanged,
  onClose,
}: {
  title: string;
  row: ExplainableRow;
  kit: ViewKit;
  /** Goal I: the row's deferral facts, for a missing patch. */
  defer?: RowDefer;
  /** Goal J: the package of a missing patch and the servers that miss it. */
  listen?: { pkg: string; servers: string[]; cves?: string[] };
  /** Goal P: the row's verdict and score card, for a missing patch. */
  review?: RowReview;
  /** Goal Q: the earlier decisions of a missing patch. Null: not read. Absent: a row with no such list. */
  seen?: Decided[] | null;
  onPicked?(): void;
  onChanged?(): void;
  onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<AiExplanation | null>(null);
  const [why, setWhy] = useState('');
  // Goal R (#605): what a "Where it listens" read showed goes under Protection on the score card. Nothing else changes.
  const [listening, setListening] = useState('');
  const card =
    review && listening
      ? {
          ...review,
          card: review.card.map((line) =>
            line.question === 'protection' ? { ...line, answer: listening } : line,
          ),
        }
      : review;
  const ask = async () => {
    setBusy(true);
    setWhy('');
    try {
      setDone(await kit.post<AiExplanation>('/v1/notice/explain', { facts: row.facts }));
    } catch (e) {
      setDone(null);
      setWhy(e instanceof Error ? e.message : 'It failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      about={row.facts.kind === 'fleet row' ? 'A server' : 'A missing patch'}
    >
      <ReadingPanel parts={row.reading} />
      {card && (
        <ReviewList
          reviews={[card]}
          one
          get={kit.get}
          may={kit.may('owners.set')}
          pick={async (input) => {
            confirmed(await kit.post<Answered>('/v1/owners/commands/set', { input }), '', 'done');
          }}
          onPicked={onPicked}
        />
      )}
      {seen !== undefined && <SeenBefore found={seen} />}
      {listen && <ListenPanel pkg={listen.pkg} servers={listen.servers} kit={kit} onRead={setListening} />}
      {listen && shieldable(listen.pkg) && (
        <ShieldPanel pkg={listen.pkg} servers={listen.servers} kit={kit} />
      )}
      {listen && askedCves(listen.cves, kit.mode).length ? (
        <LibraryPanel servers={listen.servers} cves={askedCves(listen.cves, kit.mode)} kit={kit} />
      ) : null}
      {defer && <DeferPanel defer={defer} kit={kit} onChanged={() => onChanged?.()} />}
      {kit.mode === 'LIVE' && kit.may('notice.explain') && (
        <AiPanel busy={busy} answer={done} why={why} onAsk={() => void ask()} onSave={noteSaver(done, kit)} />
      )}
      {kit.mode !== 'LIVE' && <AiPanel sample busy={false} answer={null} why="" onAsk={() => undefined} />}
    </Drawer>
  );
}
