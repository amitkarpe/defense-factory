// Goal P (#593): under a notice, each fix and each finding with no fixed version shows its verdict, score card and owner.
import { useEffect, useRef, useState } from 'react';
import { cvesOfNotice, decidedFor, type Decided } from '../../../../contract/decided.ts';
import { noticeReviews } from '../../../../contract/review.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import { ReviewList, SeenBefore } from '../../kernel/ui/index.ts';
import { confirmed, type Answered } from '../operations/api.ts';

export function NoticeReviewPanel({ row, kit }: { row: NoticeRow; kit: ListToolsKit }) {
  return (
    <>
      <NoticeSeen row={row} kit={kit} />
      <ReviewList
        reviews={noticeReviews(row)}
        get={kit.get}
        may={kit.may('owners.set')}
        pick={async (input) => {
          const answer = await kit.post<Answered>('/v1/owners/commands/set', { input });
          confirmed(answer, '', 'done');
        }}
      />
    </>
  );
}

/** Goal Q (#594): the earlier decisions about any CVE number of this notice. A notice with none named shows nothing. */
function NoticeSeen({ row, kit }: { row: NoticeRow; kit: ListToolsKit }) {
  const cves = cvesOfNotice(row).join(' ');
  const [all, setAll] = useState<Decided[] | null | undefined>(undefined);
  // The module makes a new `get` at each look: the read follows the notice, not a redraw.
  const get = useRef(kit.get);
  get.current = kit.get;
  useEffect(() => {
    let alive = true;
    setAll(undefined);
    if (!cves) return;
    get
      .current<{ data: Decided[] }>('/v1/audit/decided')
      .then((a) => alive && setAll(a.data))
      .catch(() => alive && setAll(null));
    return () => {
      alive = false;
    };
  }, [row.id, cves]);
  if (!cves || all === undefined) return null;
  return <SeenBefore found={all && decidedFor(all, { cves: cves.split(' ') })} />;
}
