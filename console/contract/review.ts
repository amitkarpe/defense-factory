// Goal P (#593): the verdict, score card and owner key of the rows of one notice, from the fields the row already holds.
// Shared by the server (the list's filter) and the page (the drawer). Nothing here reads or changes anything.
import {
  reviewKey,
  reviewOf,
  VERDICT_WORDS,
  type RowReview,
  type Verdict,
} from '../../app/src/core/review.ts';
import type { NoticeNeed, NoticeRow } from './notice.ts';

export { VERDICT_WORDS, type RowReview, type Verdict };

const FROM_FILE = 'It comes from an inventory file: no scanner and no read-back shows it.';

/** One review for each fix, each finding with no fixed version and each product that needs a person. */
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
    ...(n.needs ?? []).map((p) =>
      reviewOf(needKey(p), needLabel(p), {
        answered: true,
        shownOn: p.on ?? [],
        // A product that needs a person is never "Confirmed", also when its reason is empty.
        doubt: [p.why || 'A person must look.', n.fromFile ? FROM_FILE : ''].filter(Boolean).join(' '),
        intel: [],
      }),
    ),
  ];
}

const needKey = (p: NoticeNeed): string =>
  reviewKey('person', `${p.name.toLowerCase()}@${[...p.cves].sort().join(',')}`);
const needLabel = (p: NoticeNeed): string =>
  `${p.name}${p.cves.length === 1 ? ` (${p.cves[0]})` : p.cves.length ? ` (${p.cves.length} CVEs)` : ''}`;

/** Goal S (#606): the "Needs review" rows that a person may answer, by their review key: the product and its CVE numbers.
 * A row with no CVE number has none: a product name alone is not the same question. */
export interface AnswerRow {
  product: string;
  cves: string[];
  label: string;
  on: string[];
}
export function answerRows(n: NoticeRow): Map<string, AnswerRow> {
  const rows = new Map<string, AnswerRow>();
  const add = (key: string, product: string, words: string, label: string, on: string[]) => {
    const cves = [...new Set(words.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [])];
    // A name too long to keep whole is not cut: two products must not share one answer.
    if (cves.length && product.length <= 120)
      rows.set(key, { product, cves, label: label.slice(0, 120), on: on.slice(0, 200) });
  };
  for (const w of n.watch ?? [])
    add(reviewKey('watch', `${w.pkg}@${w.server}`), w.pkg, w.cves, `${w.pkg} on ${w.server}`, [w.server]);
  for (const p of n.needs ?? []) add(needKey(p), p.name, p.cves.join(' '), needLabel(p), p.on ?? []);
  return rows;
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
