// The Patching page's facts (docs/foundation/M4.md, slice 1), from the old card's answer. Pure: no drawing here.
// A server that was never scanned is "Not checked", never green: a scan that did not run is no all-clear.
import type { Patching } from '../../../../contract/operations.ts';
import { showSchedule } from '../../../../../app/src/core/patching.ts';
import { plural } from '../../../../../app/src/core/plural.ts';

export type Tone = 'plain' | 'info' | 'ok' | 'warn' | 'danger';
/** One number tile. `at`: a time the page writes after the note. */
export interface Fact {
  id: string;
  label: string;
  value: string;
  tone: Tone;
  note: string;
  at?: string;
}
/** One row of a panel. `at`: a time the page writes after the text. */
export interface Row {
  id: string;
  title: string;
  text: string;
  badge?: { text: string; tone: Tone };
  at?: string;
}

export const NOT_CHECKED = 'Not checked';
const DAY = 86_400_000;
const SEVERITY: Record<string, Tone> = { Critical: 'danger', Important: 'warn' };

export function patchingFacts(p: Patching, now = new Date()) {
  const scanned = p.servers.filter((s) => s.operation);
  // Some scanned, some not: the scanned ones count, but nothing is green until every server was scanned.
  const unscanned = p.servers.length - scanned.length;
  const checked = scanned.length > 0;
  const all = checked && unscanned === 0;
  const rest = unscanned ? ` · ${plural(unscanned, 'server')} not checked` : '';
  const behind = scanned.filter((s) => s.missing > 0).length;
  const security = Math.max(0, ...scanned.map((s) => s.security));
  const restart = scanned.filter((s) => s.restartPending > 0).length;
  const failed = scanned.filter((s) => s.failed > 0).length;
  const tone = (bad: boolean): Tone => (bad ? 'warn' : all ? 'ok' : 'plain');
  const tiles: Fact[] = [
    {
      id: 'behind',
      label: 'Servers behind',
      value: checked ? `${behind} of ${p.servers.length}` : '—',
      tone: checked ? tone(behind > 0) : 'plain',
      note: !checked
        ? NOT_CHECKED
        : behind
          ? `Miss approved patches${rest}`
          : all
            ? 'Every approved patch is installed'
            : `${plural(unscanned, 'server')} not checked`,
    },
    {
      id: 'missing',
      label: 'Patches missing',
      value: checked ? String(p.patches) : '—',
      tone: checked ? tone(p.patches > 0) : 'plain',
      note: !checked ? NOT_CHECKED : `Up to ${plural(security, 'security patch')} on one server${rest}`,
    },
    {
      id: 'restart',
      label: 'Restart pending',
      value: checked ? String(restart) : '—',
      tone: checked ? tone(restart + failed > 0) : 'plain',
      note: !checked
        ? NOT_CHECKED
        : failed
          ? `${plural(failed, 'server')} with a failed patch`
          : restart
            ? 'Servers wait for a restart'
            : `No server waits${rest}`,
    },
    {
      id: 'due',
      label: 'Next install',
      value: p.due.overdue
        ? 'Now'
        : `In ${plural(Math.max(1, Math.ceil((Date.parse(p.due.at) - now.getTime()) / DAY)), 'day')}`,
      tone: p.due.overdue ? 'warn' : 'plain',
      note: p.lastInstallAt ? 'Last install' : 'No install yet',
      ...(p.lastInstallAt ? { at: p.lastInstallAt } : {}),
    },
  ];
  const servers: Row[] = p.servers.map((s) => ({
    id: s.server,
    title: s.server,
    text: !s.operation
      ? 'Not scanned yet'
      : [
          s.restartPending ? `Restart pending for ${plural(s.restartPending, 'patch')}` : '',
          s.failed ? `${s.failed} failed` : '',
          s.operation === 'Install' ? 'Installed' : 'Scanned',
        ]
          .filter(Boolean)
          .join(' · '),
    badge: !s.operation
      ? { text: NOT_CHECKED, tone: 'plain' }
      : s.missing
        ? {
            text: `${plural(s.missing, 'patch')} missing${s.security ? ` · ${s.security} security` : ''}`,
            tone: 'warn',
          }
        : { text: 'Up to date', tone: 'ok' },
    ...(s.operation && s.at ? { at: s.at } : {}),
  }));
  const patches: Row[] = p.missing.map((m) => ({
    id: m.name,
    title: `${m.name} ${m.version}`,
    text: [m.servers.join(', '), m.cves.join(', ')].filter(Boolean).join(' · '),
    badge: { text: m.severity || (m.security ? 'Security' : 'Other'), tone: SEVERITY[m.severity] ?? 'plain' },
  }));
  if (p.patches > p.missing.length)
    patches.push({
      id: 'more',
      title: `…and ${p.patches - p.missing.length} more`,
      text: 'The old page installs all of them.',
    });
  const rhythm: Row[] = [
    {
      id: 'scan',
      title: 'Last scan',
      text: p.lastScanAt ? '' : 'None yet',
      ...(p.lastScanAt ? { at: p.lastScanAt } : {}),
    },
    {
      id: 'install',
      title: 'Last install',
      text: p.lastInstallAt ? '' : 'None yet',
      ...(p.lastInstallAt ? { at: p.lastInstallAt } : {}),
    },
    {
      id: 'schedule',
      title: 'Schedule',
      text: p.schedule
        ? `Scan only, ${showSchedule(p.schedule.expression)}. An install always waits for Approve.`
        : 'No weekly scan in the lab.',
    },
  ];
  const missingEmpty = all
    ? 'Every approved patch is installed.'
    : checked
      ? `Nothing missing on the scanned servers;${rest.replace(' ·', '')}.`
      : 'Not checked: no server was scanned.';
  const missingHint = all
    ? `${p.patches} in all`
    : checked
      ? `${p.patches} on the scanned servers`
      : NOT_CHECKED;
  return { checked: all, tiles, servers, patches, rhythm, missingEmpty, missingHint, running: !!p.job };
}
