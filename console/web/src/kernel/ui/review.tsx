// Goal P (#593): the verdict, the score card and the owner of each row, in a drawer. A part only: the module gives the
// reviews, the read and the way to pick an owner.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { VERDICT_WORDS, type RowReview } from '../../../../contract/review.ts';
import { Block } from './drawer.tsx';
import { SelectField } from './field.tsx';
import { say } from './notes.tsx';

interface Owners {
  /** The owner of each row that has one. Null: it could not be read, which is never "no owner". */
  of: Map<string, string> | null;
  names: string[];
}

export function ReviewList(props: {
  reviews: readonly RowReview[];
  get<A>(path: string): Promise<A>;
  /** May this person pick an owner? */
  may: boolean;
  pick(input: { key: string; label: string; owner: string }): Promise<void>;
  onPicked?(): void;
  /** The drawer's own title names the row already, so the block's title does not say it again. */
  one?: boolean;
  /** More of one row's block, under its owner (Goal S: a person's answer). */
  more?(review: RowReview): ReactNode;
  /** One line above the rows, such as how many are not shown. */
  note?: string;
}) {
  const [owners, setOwners] = useState<Owners>({ of: null, names: [] });
  const [asked, setAsked] = useState(0);
  const [busy, setBusy] = useState(false);
  // The module makes a new `get` at each look: the reads follow a pick, not a redraw.
  const get = useRef(props.get);
  get.current = props.get;
  useEffect(() => {
    let alive = true;
    void Promise.all([
      get
        .current<{ data: { key: string; owner: string }[] }>('/v1/owners/items')
        .then((a) => new Map(a.data.map((o) => [o.key, o.owner])))
        .catch(() => null),
      get
        .current<{ data: { name: string; kind: string }[] }>('/v1/people/items')
        .then((a) => a.data.filter((p) => p.kind === 'person').map((p) => p.name))
        .catch(() => []),
    ]).then(([of, names]) => alive && setOwners({ of, names }));
    return () => {
      alive = false;
    };
  }, [asked]);
  const choose = async (review: RowReview, owner: string) => {
    setBusy(true);
    try {
      await props.pick({ key: review.key, label: review.label, owner });
      say(owner ? `${owner} is the owner. Nothing runs.` : 'The owner is taken off. Nothing runs.', 'ok');
      setAsked((n) => n + 1);
      props.onPicked?.();
    } catch (e) {
      say((e as Error).message, 'danger');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {props.note && <p className="mb-4 text-sm">{props.note}</p>}
      {props.reviews.map((r) => {
        const owner = owners.of?.get(r.key) ?? '';
        // A name that left the people list still shows: it is what the log says.
        const names = owner && !owners.names.includes(owner) ? [...owners.names, owner] : owners.names;
        return (
          <Block
            key={r.key}
            part="review"
            label={`Review of ${r.label}`}
            title={`${VERDICT_WORDS[r.verdict]}${props.one ? '' : `: ${r.label}`}`}
            lines={[
              { text: r.reason },
              ...r.card.map((line) => ({ text: `${line.label}: ${line.answer}`, quiet: true })),
              { text: owners.of ? `Owner: ${owner || 'none picked in this console'}` : 'Owner: not read' },
            ]}
          >
            {props.may && owners.of && names.length > 0 && (
              <SelectField
                label={`Owner of ${r.label}`}
                placeholder="Nobody"
                value={names.indexOf(owner)}
                options={names}
                disabled={busy}
                onChange={(i) => void choose(r, i < 0 ? '' : names[i])}
              />
            )}
            {props.more?.(r)}
          </Block>
        );
      })}
    </>
  );
}
