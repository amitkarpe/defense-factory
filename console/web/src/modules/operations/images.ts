// The Images page's facts (docs/foundation/M4.md, slice 2), from the old monthly image card's answer.
// Make, replace, roll back and delete stay on the old page until M5. This page only says what Approve would do.
import type { Images } from '../../../../contract/operations.ts';
import { BASE } from '../../../../../app/src/core/images.ts';
import { plural } from '../../../../../app/src/core/plural.ts';
import { dueIn, type CardFacts, type Row } from './facts.ts';

const STATE = {
  available: { text: 'Ready', tone: 'ok' },
  pending: { text: 'Being made', tone: 'info' },
  failed: { text: 'Failed', tone: 'danger' },
} as const;

export function imagesFacts(p: Images, now = new Date()): CardFacts {
  const newest = p.images.find((i) => i.name === p.newest);
  const behind = newest ? p.servers.filter((s) => s.image !== newest.name).length : 0;
  const servers: Row[] = p.servers.map((s) => ({
    id: s.server,
    title: s.server,
    text: `${s.image === BASE ? p.baseName || 'the base image of the lab' : s.image}${s.launched ? ' · started' : ''}`,
    badge:
      newest && s.image === newest.name
        ? { text: 'Newest image', tone: 'ok' }
        : {
            text:
              s.image === BASE
                ? 'Base image'
                : s.image.startsWith('defense-factory-image-')
                  ? 'Older image'
                  : 'Another image',
            tone: 'warn',
          },
    ...(s.launched ? { at: s.launched } : {}),
  }));
  const images: Row[] = p.images.map((i) => ({
    id: i.name,
    title: `${i.name}${i.name === p.newest ? ' · newest' : ''}`,
    text: [
      i.state === 'available' ? `${i.installed} approved patches installed, none missing` : '',
      i.usedBy.length ? `used by ${i.usedBy.join(', ')}` : 'no server runs from it',
      'made',
    ]
      .filter(Boolean)
      .join(' · '),
    badge: STATE[i.state],
    at: i.createdAt,
  }));
  const plan: Row[] = [
    {
      id: 'replace',
      title: 'Replace',
      text: p.replace.length
        ? `Approve covers ${p.newest}. Order: ${p.replace.join(', then ')}. It stops at the first problem.`
        : 'No server to replace.',
    },
    {
      id: 'make',
      title: 'Make',
      text: p.cannotMake ? `No new image now: ${p.cannotMake}` : 'A new image can be made on the old page.',
    },
    {
      id: 'rollback',
      title: 'Roll back',
      text: p.rollback.length
        ? p.rollback
            .map((t) => `${t.server} goes back to ${t.to === BASE ? 'the base image' : t.to}`)
            .join('; ')
        : 'No server to roll back.',
    },
    {
      id: 'rhythm',
      title: 'Rhythm',
      text: 'Every 30 days, after the weekly patching. A replace waits for Approve.',
    },
  ];
  return {
    summary: `A fully patched copy of lab server a. New servers start from it. ${p.summary}`,
    tiles: [
      {
        id: 'newest',
        label: 'Newest image',
        icon: 'image',
        value: newest ? 'Ready' : 'None',
        tone: newest ? 'ok' : 'warn',
        note: newest ? 'Made' : 'Make one on the old page',
        ...(newest ? { at: newest.createdAt } : {}),
      },
      {
        id: 'behind',
        label: 'Servers not on it',
        icon: 'servers',
        value: newest ? `${behind} of ${p.servers.length}` : '—',
        tone: !newest ? 'plain' : behind ? 'warn' : 'ok',
        note: !newest
          ? 'No image yet'
          : behind
            ? 'Approve replaces them'
            : 'Every server runs from it',
      },
      {
        id: 'old',
        label: 'Old images',
        icon: 'old',
        value: String(p.old.length),
        tone: p.old.length ? 'warn' : 'plain',
        note: p.old.length ? 'No server runs from them' : 'Nothing to delete',
      },
      {
        id: 'due',
        label: 'Next image',
        icon: 'due',
        value: dueIn(p.due, now),
        tone: p.due.overdue ? 'warn' : 'plain',
        note: 'Every 30 days',
      },
    ],
    panels: [
      { title: 'Servers', hint: `${p.servers.length} in the lab`, rows: servers, empty: 'No server.' },
      { title: 'What Approve would do', hint: 'Read only', rows: plan, empty: '' },
      {
        title: 'Lab images',
        hint: plural(p.images.length, 'image'),
        rows: images,
        empty: 'No image yet. The first one is made on the old page.',
      },
    ],
    running: !!p.job,
    ...(p.servers.length ? {} : { empty: 'No lab server is running.' }),
  };
}
