// The Functions page's facts (docs/foundation/M4.md, slice 5), from the old Lambda function card's answer.
// A function that could not be scanned (red), or was not judged (OSV did not answer, an unknown runtime, a layer), is never green.
import type { Functions } from '../../../../contract/operations.ts';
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

export function functionsFacts(p: Functions, now = new Date()): CardFacts {
  const fns = p.functions ?? [];
  const old = fns.filter((f) => f.status === 'deprecated');
  // Each vulnerable library counts, not each function that holds one (Codex, #262).
  const libs = fns.filter((f) => f.scanned).reduce((n, f) => n + f.libs.length, 0);
  const unjudged = (f: (typeof fns)[number]) =>
    !f.scanned || f.status === 'unknown' || !f.osvOk || !!f.layers;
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
          id: 'functions',
          label: 'Functions',
          icon: 'fn',
          value: String(fns.length),
          tone: 'plain',
          note: `Named ${p.prefix}…`,
        },
        {
          id: 'old',
          label: 'Old runtime',
          icon: 'old',
          value: String(old.length),
          tone: old.length ? 'warn' : 'plain',
          note: `A fix moves to ${p.target ?? 'the newest runtime'}`,
        },
        {
          id: 'libs',
          label: 'Vulnerable libraries',
          icon: 'security',
          value: String(libs),
          tone: libs ? 'warn' : 'plain',
          note: fns.some(unjudged)
            ? `${plural(fns.filter(unjudged).length, 'function')} not judged`
            : 'Each function read in both sources',
        },
      ]
    : [none('functions', 'Functions'), none('old', 'Old runtime'), none('libs', 'Vulnerable libraries')];
  tiles.push({
    id: 'due',
    label: 'Next check',
    icon: 'due',
    value: dueIn(p.due, now),
    tone: p.due.overdue ? 'warn' : 'plain',
    note: p.at ? 'Last check' : 'No check yet',
    ...(p.at ? { at: p.at } : {}),
  });
  const rows: Row[] = fns.map((f) => ({
    id: f.name,
    title: f.name,
    text: `${f.runtime}${f.since ? `, not supported since ${f.since}` : ''} · code ${f.codeSha} · changed`,
    at: f.lastModified,
    badge: !f.scanned
      ? { text: 'Could not be scanned', tone: 'danger' }
      : f.status === 'deprecated'
        ? { text: 'Old runtime', tone: 'warn' }
        : f.libs.length
          ? { text: plural(f.libs.length, 'vulnerable library'), tone: 'warn' }
          : unjudged(f)
            ? { text: 'Not judged', tone: 'plain' }
            : { text: 'Clean in both sources', tone: 'ok' },
  }));
  const plan: Row[] = offers.map((o) => ({
    id: o.name,
    title: o.name,
    text: [
      o.toRuntime ? `${o.runtime} → ${o.toRuntime}` : '',
      o.libs.length ? `libraries: ${o.libs.map((l) => `${l.name} ${l.installed}`).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
  }));
  const notYet = 'Not checked: no function check yet.';
  return {
    summary: [
      p.checked ? (p.summary ?? '') : "No function check yet. Only each function's own code is read.",
      p.checked && !p.fresh ? 'The last check is more than an hour old.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    tiles,
    panels: [
      {
        title: 'Functions',
        hint: p.checked ? plural(fns.length, 'function') : NOT_CHECKED,
        rows,
        empty: p.checked ? 'No function in this lab.' : notYet,
      },
      {
        title: 'What a fix would do',
        hint: 'Read only',
        rows: plan,
        empty: p.checked ? 'Nothing to fix.' : notYet,
      },
    ],
    running: !!p.job,
  };
}

/** The Functions buttons (M5, slice 4), as on the old card: Check now; a fix of the functions the check offers,
 * while the check is fresh. The bridge refuses it when the list changed since this page read it (`set`). */
export function functionsCommands(p: Functions): CardCommand[] {
  const offers = p.offers ?? [];
  return [
    ...(p.checked && p.fresh && p.set && offers.length
      ? [asked('function-fix', `Ask to fix ${plural(offers.length, 'function')}`, { set: p.set })]
      : []),
    checkNow('function-check'),
  ];
}
