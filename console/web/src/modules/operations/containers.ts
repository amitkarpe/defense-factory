// The Containers page's facts (docs/foundation/M4.md, slice 5), from the old container image card's answer.
// An image that could not be scanned (red), or that only one source found clean (blue), is never green. M5, slice 4: Check now and a rebuild (a second look).
import type { Containers } from '../../../../contract/operations.ts';
import { provenImages } from '../../../../../app/src/core/containers.ts';
import { plural } from '../../../../../app/src/core/plural.ts';
import {
  asked,
  checkNow,
  dueIn,
  NOT_CHECKED,
  type CardCommand,
  type CardFacts,
  type Fact,
  type Row,
} from './facts.ts';

/** Who read the images: Trivy (no source named), Amazon Inspector (Goal E), or both. */
const readers = (images: { source?: 'Trivy' | 'Inspector' }[]): string => {
  const names = [...new Set(images.map((i) => i.source ?? 'Trivy'))];
  return names.length > 1
    ? 'Trivy and Amazon Inspector read'
    : names[0] === 'Inspector'
      ? 'Amazon Inspector reads'
      : 'Trivy reads';
};

export function containersFacts(p: Containers, now = new Date()): CardFacts {
  const images = p.images ?? [];
  const proven = provenImages(p.proof);
  // Two sources (Goal E): an image counts as "with vulnerabilities" when EITHER source found some, and as "could not be scanned" when
  // either source could not read it (not proven, never clean).
  const all = [...images, ...(p.inspector ?? [])];
  const tags = [...new Set(all.map((i) => i.tag))];
  const of = (tag: string) => all.filter((i) => i.tag === tag);
  const open = tags.filter((t) => of(t).some((i) => i.scanned && i.total > 0));
  // The two sources do not name the same vulnerabilities, so their critical counts are never added or merged into one total: each is shown by its own name.
  const crit = (list: { scanned: boolean; counts: { CRITICAL?: number } }[]) =>
    list.filter((i) => i.scanned).reduce((n, i) => n + (i.counts.CRITICAL ?? 0), 0);
  const trivyCritical = crit(images);
  const inspectorCritical = crit(p.inspector ?? []);
  const critical = trivyCritical + inspectorCritical;
  const criticalNote = p.inspector?.length
    ? `Critical: ${trivyCritical} by Trivy, ${inspectorCritical} by Inspector`
    : `${critical} critical in all`;
  const unread = tags.filter((t) => of(t).some((i) => !i.scanned)).length;
  const offers = p.offers ?? [];
  const none = (id: string, label: string): Fact => ({
    id,
    label,
    icon: 'notChecked',
    value: '—',
    tone: 'plain',
    note: NOT_CHECKED,
  });
  const tiles: Fact[] = p.checked
    ? [
        {
          id: 'images',
          label: 'Images',
          icon: 'container',
          value: String(images.length),
          tone: 'plain',
          note: `In ${p.repo}`,
        },
        {
          id: 'open',
          label: 'With vulnerabilities',
          icon: 'security',
          value: String(open.length),
          tone: critical ? 'danger' : open.length ? 'warn' : 'plain',
          note: unread ? `${plural(unread, 'image')} could not be scanned` : criticalNote,
        },
        {
          id: 'rebuild',
          label: 'Can be rebuilt',
          icon: 'fix',
          value: String(offers.length),
          tone: offers.length ? 'warn' : 'plain',
          note: p.base ? `On ${p.base}` : 'No newest base read',
        },
      ]
    : [none('images', 'Images'), none('open', 'With vulnerabilities'), none('rebuild', 'Can be rebuilt')];
  tiles.push({
    id: 'due',
    label: 'Next check',
    icon: 'due',
    value: dueIn(p.due, now),
    tone: p.due.overdue ? 'warn' : 'plain',
    note: p.at ? 'Last check' : 'No check yet',
    ...(p.at ? { at: p.at } : {}),
  });
  // The second source can overrule a clean read (Goal E): never green when Inspector found something or could not scan the image.
  const disagree = (tag: string): { text: string; tone: 'danger' | 'warn' } | undefined => {
    const second = (p.inspector ?? []).find((x) => x.tag === tag);
    if (!second) return undefined;
    if (!second.scanned)
      return { text: 'Trivy found none · Inspector could not scan: not proven', tone: 'warn' };
    return second.total
      ? {
          text: `Trivy found none · Inspector found ${plural(second.total, 'known vulnerability')}${second.counts.CRITICAL ? ` · ${second.counts.CRITICAL} critical` : ''}`,
          tone: second.counts.CRITICAL ? 'danger' : 'warn',
        }
      : undefined;
  };
  const rows: Row[] = images.map((i) => ({
    id: `${i.tag}-${i.digest}`,
    title: i.tag,
    text: `${i.os || 'OS not read'} · ${i.digest} · pushed`,
    at: i.pushed,
    badge: !i.scanned
      ? { text: 'Could not be scanned', tone: 'danger' }
      : i.total
        ? {
            text: `${plural(i.total, 'known vulnerability')}${i.counts.CRITICAL ? ` · ${i.counts.CRITICAL} critical` : ''}`,
            tone: i.counts.CRITICAL ? 'danger' : 'warn',
          }
        : disagree(i.tag)
          ? disagree(i.tag)!
          : proven.some((x) => x.tag === i.tag && x.digest === i.digest)
            ? { text: 'Both checks agree: none known', tone: 'ok' }
            : { text: `${i.source ?? 'Trivy'} found none: one source`, tone: 'info' },
  }));
  const second: Row[] = (p.inspector ?? []).map((i) => ({
    id: `inspector-${i.tag}-${i.digest}`,
    title: i.tag,
    text: i.scanned ? `${i.os || 'OS not read'} · ${i.digest}` : (i.error ?? 'Inspector gave no answer.'),
    at: i.pushed,
    badge: !i.scanned
      ? { text: 'Could not be scanned', tone: 'danger' }
      : i.total
        ? {
            text: `${plural(i.total, 'known vulnerability')}${i.counts.CRITICAL ? ` · ${i.counts.CRITICAL} critical` : ''}`,
            tone: i.counts.CRITICAL ? 'danger' : 'warn',
          }
        : { text: 'Inspector found none: one source', tone: 'info' },
  }));
  const plan: Row[] = offers.map((o) => ({
    id: o.tag,
    title: `${o.tag} → ${o.newTag}`,
    text: `${plural(o.total, 'known vulnerability')} · rebuilt on ${o.base}`,
  }));
  const proposals: Row[] = (p.proposals ?? []).map((x) => ({
    id: x.tag,
    title: x.tag,
    text: `${x.text} The source image is never changed.`,
  }));
  const candidates: Row[] = (p.candidates ?? []).map((x) => ({
    id: x.candidate,
    title: x.candidate,
    text: `${x.source}: ${x.text}`,
    badge:
      x.verdict === 'better'
        ? { text: 'Better', tone: 'ok' }
        : x.verdict === 'not-better'
          ? { text: 'Not better', tone: 'danger' }
          : { text: 'Not proven', tone: 'warn' },
  }));
  const notYet = 'Not checked: no container check yet.';
  return {
    summary: [
      `${readers(images)} the images of ${p.repo}; the check changes nothing.`,
      p.checked ? (p.summary ?? '') : 'No container check yet.',
      p.checked && !p.fresh ? 'The last check is more than an hour old.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    tiles,
    panels: [
      {
        title: 'Images',
        hint: p.checked ? plural(images.length, 'image') : NOT_CHECKED,
        rows,
        empty: p.checked ? 'No image in the repo.' : notYet,
      },
      ...(second.length
        ? [
            {
              title: 'Amazon Inspector, second source',
              hint: plural(second.length, 'image'),
              rows: second,
              empty: '',
            },
          ]
        : []),
      ...(proposals.length
        ? [
            {
              title: 'Proposed fix, one per image',
              hint: 'Text only: nothing is built',
              rows: proposals,
              empty: 'No image needs a fix.',
            },
          ]
        : []),
      ...(candidates.length
        ? [
            {
              title: 'Candidates: before and after',
              hint: 'Critical and high, and no new finding',
              rows: candidates,
              empty: 'No candidate was scanned.',
            },
          ]
        : []),
      {
        title: 'What a rebuild would do',
        hint: 'Read only',
        rows: plan,
        empty: p.checked ? 'No image to rebuild.' : notYet,
      },
    ],
    running: !!p.job,
  };
}

/** The Containers buttons (M5, slice 4), as on the old card: Check now; a rebuild of the images the check offers,
 * while the check is fresh. The bridge refuses it when the list changed since this page read it (`set`). */
export function containersCommands(p: Containers): CardCommand[] {
  const offers = p.offers ?? [];
  return [
    ...(p.checked && p.fresh && p.set && offers.length
      ? [
          asked('container-rebuild', `Ask to rebuild ${plural(offers.length, 'image')} on the newest base`, {
            set: p.set,
          }),
        ]
      : []),
    ...(p.checked && p.fresh && p.proposalSet && (p.proposals ?? []).length
      ? [
          asked(
            'container-propose',
            `Ask for ${plural((p.proposals ?? []).length, 'proposed Dockerfile change')} as a file`,
            { set: p.proposalSet },
          ),
        ]
      : []),
    checkNow('container-check'),
  ];
}
