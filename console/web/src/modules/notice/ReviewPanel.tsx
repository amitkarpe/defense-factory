// Goal P (#593): under a notice, each fix and each finding with no fixed version shows its verdict, score card and owner.
import { noticeReviews } from '../../../../contract/review.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import { ReviewList } from '../../kernel/ui/index.ts';
import { confirmed, type Answered } from '../operations/api.ts';

export function NoticeReviewPanel({ row, kit }: { row: NoticeRow; kit: ListToolsKit }) {
  return (
    <ReviewList
      reviews={noticeReviews(row)}
      get={kit.get}
      may={kit.may('owners.set')}
      pick={async (input) => {
        const answer = await kit.post<Answered>('/v1/owners/commands/set', { input });
        confirmed(answer, '', 'done');
      }}
    />
  );
}
