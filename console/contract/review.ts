// Goal P (#593): the verdict, score card and owner key of the rows of one notice, from the fields the row already holds.
// Shared by the server (the list's filter) and the page (the drawer). Nothing here reads or changes anything.
import {
  reviewKey,
  reviewOf,
  VERDICT_WORDS,
  type RowReview,
  type Verdict,
} from '../../app/src/core/review.ts';
import type { NoticeRow } from './notice.ts';

export { VERDICT_WORDS, type RowReview, type Verdict };

const FROM_FILE = 'It comes from an inventory file: no scanner and no read-back shows it.';

/** One review for each fix and each finding with no fixed version. */
export function noticeReviews(n: NoticeRow): RowReview[] {
  const doubt = n.fromFile ? { doubt: FROM_FILE } : {};
  return [
    ...n.fixes.map((f) =>
      reviewOf(reviewKey('fix', `${f.pkg}@${f.fixedVersion}`), `${f.pkg} → ${f.fixedVersion}`, {
        answered: true,
        shownOn: f.on ?? [],
        // No rating: "urgent" is also set for a CVE on the CISA list, or when that list was not read, so it is not
        // what the source said. The card then says "not known".
        intel: f.intel ?? [],
        ...(f.restart ? { restart: true } : {}),
        ...doubt,
      }),
    ),
    ...(n.watch ?? []).map((w) =>
      reviewOf(reviewKey('watch', `${w.pkg}@${w.server}`), `${w.pkg} on ${w.server}`, {
        answered: true,
        shownOn: [w.server],
        hasFix: false,
        severity: w.severity,
        intel: w.intel ?? [],
        ...doubt,
      }),
    ),
  ];
}

/** One verdict for the whole notice: "Needs review" while anything in it waits for a person. */
export function noticeVerdict(n: NoticeRow): Verdict {
  const waits =
    // An inventory file alone is no check, also when it names nothing to fix.
    !!n.fromFile ||
    n.state === 'person' ||
    (n.answers?.person ?? 0) > 0 ||
    n.person.length > 0 ||
    n.problems.length > 0 ||
    (n.unchecked?.length ?? 0) > 0 ||
    !!n.behind ||
    !!n.watchTotal ||
    !!n.register?.some((r) => r.outcome === 'person' || !r.before);
  const reviews = noticeReviews(n);
  if (waits || reviews.some((r) => r.verdict === 'needs-review')) return 'needs-review';
  if (reviews.length) return 'confirmed';
  // Rows were read, and none needs a fix or a person.
  return n.items > 0 ? 'not-actionable' : 'needs-review';
}
