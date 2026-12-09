// Goal P (#593): under a notice, each fix, each finding with no fixed version and each product that needs a person shows
// its verdict, score card and owner. Goal S (#606): the last two also show and take a person's answer.
import { useEffect, useRef, useState } from 'react';
import { cvesOfNotice, decidedFor, type Decided } from '../../../../contract/decided.ts';
import { answerRows, noticeReviews } from '../../../../contract/review.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import { AnswerBox, ReviewList, SeenBefore } from '../../kernel/ui/index.ts';
import { confirmed, type Answered } from '../operations/api.ts';
import type { AnswerFact } from '../../../../contract/answers.ts';

export function NoticeReviewPanel({ row, kit }: { row: NoticeRow; kit: ListToolsKit }) {
  const rows = answerRows(row);
  const [answers, setAnswers] = useState<AnswerFact[] | null | undefined>(undefined);
  const [asked, setAsked] = useState(0);
  const get = useRef(kit.get);
  get.current = kit.get;
  const any = rows.size > 0;
  useEffect(() => {
    let alive = true;
    if (!any) return;
    get
      .current<{ data: AnswerFact[] }>('/v1/answers/items')
      .then((a) => alive && setAnswers(a.data))
      .catch(() => alive && setAnswers(null));
    return () => {
      alive = false;
    };
  }, [row.id, any, asked]);
  return (
    <>
      <NoticeSeen row={row} kit={kit} again={asked} />
      <ReviewList
        note={
          row.needsTotal
            ? `${row.needsTotal} products need a person; ${row.needs?.length ?? 0} of them have a card here.`
            : ''
        }
        more={(review) => {
          const found = rows.get(review.key);
          if (!found || answers === undefined) return null;
          return (
            <AnswerBox
              // A half-written answer never moves to another notice's row.
              key={`${row.id}:${review.key}`}
              row={found}
              all={answers}
              may={kit.may('answers.record')}
              send={async (input) => {
                confirmed(await kit.post<Answered>('/v1/answers/commands/record', { input }), '', 'done');
                setAsked((n) => n + 1);
              }}
            />
          );
        }}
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
function NoticeSeen({ row, kit, again }: { row: NoticeRow; kit: ListToolsKit; again: number }) {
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
  }, [row.id, cves, again]);
  if (!cves || all === undefined) return null;
  return <SeenBefore found={all && decidedFor(all, { cves: cves.split(' ') })} />;
}
