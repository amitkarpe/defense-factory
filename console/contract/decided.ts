// Goal Q (#594): what was decided before, as the server answers it and the pages say it. The rule is app/src/core/decided.ts.
import { DECIDED_WORDS, type Decided } from '../../app/src/core/decided.ts';
import type { NoticeRow } from './notice.ts';

export { decidedFor, type Decided } from '../../app/src/core/decided.ts';

/** Every CVE number a notice row names, in any of its lists: a hosted or "not ours" product has its numbers in the
 * register only, and its earlier confirm must be found too. */
export const cvesOfNotice = (row: NoticeRow): string[] => {
  const words = [
    ...row.fixes.map((f) => f.cves),
    ...(row.watch ?? []).map((w) => w.cves),
    ...(row.register ?? []).flatMap((r) => r.cves),
    ...row.person,
    ...(row.needs ?? []).flatMap((p) => p.cves),
    ...(row.handled ?? []),
    ...(row.safe ?? []),
  ].join(' ');
  return [...new Set(words.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [])];
};

/** One record in plain words. The day is the Singapore day. */
export function decidedLine(d: Decided): string {
  const at = Date.parse(d.at);
  const day = Number.isNaN(at)
    ? d.at
    : new Date(at).toLocaleDateString('en-GB', {
        timeZone: 'Asia/Singapore',
        day: 'numeric',
        month: 'short',
      });
  return [
    `${DECIDED_WORDS[d.kind]}: ${d.pkgs.join(', ') || 'package not named'}, ${day}, by ${d.who}`,
    d.test ? 'test approval' : '',
    d.imported ? 'from a memory file' : '',
    d.note,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The short words of a list row: the kinds found, newest first, each once. A kind that only tests decided says so. */
export const seenWords = (found: readonly Decided[]): string => {
  const words = [...new Set(found.map((d) => d.kind))].map(
    (kind) => `${DECIDED_WORDS[kind]}${found.every((d) => d.kind !== kind || d.test) ? ' (test)' : ''}`,
  );
  return words.length ? `Seen before: ${words.join(', ')}` : '';
};
