// The Costs page's facts (docs/foundation/M4.md, slice 4), from the old cost and tidy-up card's answer.
// No cost check yet is "Not checked", never green. M5, slice 3: Check now (one person) and a tidy-up (a second look).
import type { Costs, ShownWaste } from '../../../../contract/operations.ts';
import { usd, wasteLabel } from '../../../../../app/src/core/costs.ts';
import { plural } from '../../../../../app/src/core/plural.ts';
import {
  dueIn,
  NOT_CHECKED,
  type CardCommand,
  type CardFacts,
  type Fact,
  type Row,
  type Tone,
} from './facts.ts';

const cost = (w: ShownWaste) => `${w.upTo ? 'up to ' : ''}${usd(w.monthly)} a month`;
const wasteRow =
  (tone: Tone) =>
  (w: ShownWaste, i: number): Row => ({
    id: `${w.kind}-${w.name}-${i}`,
    title: w.name,
    text: `${wasteLabel(w.kind)}${w.size ? ` · ${w.size} GiB${w.type ? ` ${w.type}` : ''}` : ''}${w.created ? ' · since' : ''}`,
    badge: { text: cost(w), tone },
    ...(w.created ? { at: w.created } : {}),
  });

export function costsFacts(p: Costs, now = new Date()): CardFacts {
  const mine = p.mine ?? [];
  const others = p.others ?? [];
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
          id: 'total',
          label: 'Unused, a month',
          icon: 'cost',
          value: usd(p.total ?? 0),
          tone: mine.length + others.length ? 'warn' : 'ok',
          note: `Up to this, for ${plural(mine.length + others.length, 'thing')} that look unused`,
        },
        {
          id: 'mine',
          label: "This project's leftovers",
          icon: 'old',
          value: usd(p.mineTotal ?? 0),
          tone: mine.length ? 'warn' : 'ok',
          note: mine.length
            ? `${plural(mine.length, 'leftover')} can be deleted here`
            : 'This project left nothing',
        },
        {
          id: 'others',
          label: 'Other work',
          icon: 'servers',
          value: usd(p.othersTotal ?? 0),
          tone: 'plain',
          note: `${plural(others.length, 'thing')} on a list for the owner`,
        },
      ]
    : [
        none('total', 'Unused, a month'),
        none('mine', "This project's leftovers"),
        none('others', 'Other work'),
      ];
  tiles.push({
    id: 'due',
    label: 'Next check',
    icon: 'due',
    value: dueIn(p.due, now),
    tone: p.due.overdue ? 'warn' : 'plain',
    note: p.at ? 'Last check' : 'No check yet',
    ...(p.at ? { at: p.at } : {}),
  });
  const gaps: Row[] = (p.gaps ?? []).map((g) => ({
    id: g.kind,
    title: g.kind[0].toUpperCase() + g.kind.slice(1),
    text: `${g.missing} of ${g.of} have no owner tag or no project tag`,
    badge: g.missing ? { text: `${g.missing} without`, tone: 'warn' } : { text: 'All tagged', tone: 'ok' },
  }));
  const notYet = 'Not checked: no cost check yet.';
  return {
    summary: [
      'Things that cost money and look unused. The check only reads.',
      p.checked ? (p.summary ?? '') : 'No cost check yet.',
      p.checked && !p.fresh ? 'The last check is more than an hour old.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    tiles,
    panels: [
      {
        title: "This project's leftovers",
        hint: p.checked ? `${usd(p.mineTotal ?? 0)} a month` : NOT_CHECKED,
        rows: mine.map(wasteRow('warn')),
        empty: p.checked ? 'None. This project left nothing behind.' : notYet,
      },
      {
        title: 'Tags',
        hint: 'Owner and project',
        rows: gaps,
        empty: p.checked ? 'Nothing to tag.' : notYet,
      },
      {
        title: 'Other work: a list for the owner',
        hint: p.checked ? `${usd(p.othersTotal ?? 0)} a month · read only` : NOT_CHECKED,
        rows: others.map(wasteRow('plain')),
        empty: p.checked ? 'Nothing else looks unused.' : notYet,
      },
    ],
    running: !!p.job,
  };
}

/** The Costs buttons (M5, slice 3), as on the old card. Check now answers at once. The tidy-up deletes this project's
 * leftovers only; the bridge refuses it when the list changed since this page read it (`set`). */
export function costsCommands(p: Costs): CardCommand[] {
  const mine = p.mine ?? [];
  return [
    ...(p.checked && p.fresh && p.set && mine.length
      ? [
          {
            id: 'cost-tidy',
            title: `Ask to delete ${plural(mine.length, 'leftover')}, save ${usd(p.mineTotal ?? 0)} a month`,
            action: 'operations.cost-tidy',
            input: { set: p.set },
            said: 'Asked. A manager who did not ask decides, in Approvals.',
            ends: 'asked' as const,
          },
        ]
      : []),
    {
      id: 'cost-check',
      title: 'Check now',
      action: 'operations.cost-check',
      input: {},
      said: 'Checked. The page shows the new answer.',
      ends: 'done',
    },
  ];
}
