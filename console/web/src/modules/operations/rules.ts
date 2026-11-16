// The Rules page's facts (docs/foundation/M4.md, slice 3), from the old rule checks card's answer (Prowler).
// No rule check yet is "Not checked", never green. M5, slice 3: Check now (one person) and a fix (a second look).
import type { Rules } from '../../../../contract/operations.ts';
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

const SEVERITY: Record<string, Tone> = { critical: 'danger', high: 'danger', medium: 'warn' };
const severity = (s: string) => ({ text: s, tone: SEVERITY[s] ?? 'plain' });

export function rulesFacts(p: Rules, now = new Date()): CardFacts {
  const c = p.checked ? p.counts : undefined;
  const none = (id: string, label: string): Fact => ({
    id,
    label,
    icon: 'notChecked',
    value: '—',
    tone: 'plain',
    note: NOT_CHECKED,
  });
  const tiles: Fact[] = c
    ? [
        {
          id: 'failed',
          label: 'Failed findings',
          icon: 'security',
          value: String(c.fail),
          tone: c.critical || c.high ? 'danger' : c.fail ? 'warn' : 'ok',
          note: `${c.critical} critical · ${c.high} high · ${c.medium} medium`,
        },
        {
          id: 'ours',
          label: "This project's",
          icon: 'fix',
          value: String(c.ours),
          tone: c.ours ? 'warn' : 'ok',
          note: `${c.fixable} can be fixed here`,
        },
        {
          id: 'pass',
          label: 'Passed',
          icon: 'clean',
          value: String(c.pass),
          tone: 'plain',
          note: `Of ${plural(c.total, 'finding')} checked`,
        },
      ]
    : [none('failed', 'Failed findings'), none('ours', "This project's"), none('pass', 'Passed')];
  tiles.push({
    id: 'due',
    label: 'Next check',
    icon: 'due',
    value: dueIn(p.due, now),
    tone: p.due.overdue ? 'warn' : 'plain',
    note: p.at ? 'Last check' : 'No check yet',
    ...(p.at ? { at: p.at } : {}),
  });
  const offers: Row[] = (p.offers ?? []).map((o) => ({
    id: o.fix,
    title: o.label,
    text: `${o.targets.join(', ')} · Rule not met: ${o.rules.join('; ')}`,
    badge: severity(o.severity),
    // The old card's tick box: the fixes that need no extra money are ticked first (row 41).
    ticked: o.ticked,
  }));
  const person: Row[] = (p.person ?? []).map((g) => ({
    id: g.rule,
    title: g.title,
    text: `${g.resources.join(', ')}${g.unseen ? ' · not seen in the re-check' : ''}`,
    badge: severity(g.severity),
  }));
  const rest: Row[] = (p.rest ?? []).map((g) => ({
    id: g.rule,
    title: g.title,
    text: `${g.service} · ${plural(g.count, 'resource')}`,
    badge: severity(g.severity),
  }));
  if ((p.restRules ?? 0) > rest.length)
    rest.push({
      id: 'more',
      title: `…and ${(p.restRules ?? 0) - rest.length} more rules`,
      text: 'Report only.',
    });
  const notYet = 'Not checked: no rule check yet.';
  return {
    summary: [
      'Open ports, encryption, logging: Prowler reads the account and changes nothing.',
      p.installed ? '' : 'Prowler is not installed on this Mac.',
      c ? (p.summary ?? '') : 'No rule check yet.',
      c && !p.fresh ? 'The last check is more than an hour old.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    tiles,
    panels: [
      {
        title: 'Fixes on offer',
        hint: "This project's resources",
        rows: offers,
        empty: c ? 'No fix on offer.' : notYet,
      },
      {
        title: 'A person looks',
        hint: 'No fix here',
        rows: person,
        empty: c ? 'Nothing for a person.' : notYet,
      },
      {
        title: 'The rest of the account',
        hint: c ? `${plural(p.restRules ?? 0, 'rule')} not met · report only` : NOT_CHECKED,
        rows: rest,
        empty: c ? 'Every rule is met on other resources.' : notYet,
      },
    ],
    running: !!p.job,
  };
}

/** The Rules buttons (M5, slice 3), as on the old card. Check now runs at once. The fix covers the fixes the person
 * ticked (row 41), or the card's own ticks before any tick; the bridge refuses it when the list changed since this page
 * read it (`set`). Nothing ticked: the button stays, disabled, and asks for nothing. */
export function rulesCommands(p: Rules, chosen?: ReadonlySet<string>): CardCommand[] {
  const check: CardCommand = {
    id: 'rule-check',
    title: 'Check now',
    action: 'operations.rule-check',
    input: {},
    said: 'Check started. This page follows it.',
  };
  const picked = (p.offers ?? []).filter((o) => (chosen ? chosen.has(o.fix) : o.ticked));
  const targets = picked.reduce((n, o) => n + o.targets.length, 0);
  return [
    ...(p.checked && p.fresh && p.set && (p.offers ?? []).length
      ? [
          {
            id: 'rule-fix',
            title: `Ask to fix ${plural(targets, 'finding')}`,
            action: 'operations.rule-fix',
            input: { set: p.set, fixes: picked.map((o) => o.fix) },
            said: 'Asked. A manager who did not ask decides, in Approvals.',
            ends: 'asked' as const,
            disabled: !picked.length,
          },
        ]
      : []),
    ...(p.installed ? [check] : []),
  ];
}
