// The Patching page's facts (docs/foundation/M4.md, slice 1), from the old card's answer. Pure: no drawing here.
// A server that was never scanned is "Not checked", never green: a scan that did not run is no all-clear.
import type { Deferral } from '../../../../contract/deferrals.ts';
import type { Patching } from '../../../../contract/operations.ts';
import { findingRow, serverRow } from '../../../../contract/explainrows.ts';
import { leftOutWords } from '../../../../../app/src/core/risk.ts';
import {
  callFor,
  callLine,
  CALL_LIMITS,
  INPUT_FILTERED,
  type CallAnswer,
} from '../../../../../app/src/core/call.ts';
import { deferralState } from '../../../../../app/src/core/deferral.ts';
import { intelAgeLine, intelOfCves, intelSummary, readIntelList } from '../../../../../app/src/core/intel.ts';
import { showSchedule } from '../../../../../app/src/core/patching.ts';
import { plural } from '../../../../../app/src/core/plural.ts';
import {
  NEED_WORDS,
  PLAN_NOTE,
  planLine,
  restartGroups,
  type PlanRow,
  type RestartNeed,
} from '../../../../../app/src/core/restartgroups.ts';
import {
  dueIn,
  NOT_CHECKED,
  timeRow,
  type CardCommand,
  type CardFacts,
  type Fact,
  type Row,
  type Tone,
} from './facts.ts';

export { NOT_CHECKED };
import { reviewKey, reviewOf, VERDICT_WORDS } from '../../../../../app/src/core/review.ts';
import type { RowOwner } from '../../../../contract/owners.ts';
import { decidedFor, seenWords, type Decided } from '../../../../contract/decided.ts';

const SEVERITY: Record<string, Tone> = { Critical: 'danger', Important: 'warn' };

/** The key of a missing patch in the deferral store: the name and the version, with only the characters a key may hold. */
export const deferKey = (m: { name: string; version: string }): string =>
  `patch:${`${m.name}@${m.version}`.replace(/[^A-Za-z0-9._:@/+-]/g, '_')}`.slice(0, 210);

/** `deferrals`: the console's answer to /v1/deferrals/items (the standing ones). Missing: the page shows no deferral. */
export function patchingFacts(
  p: Patching,
  now = new Date(),
  deferrals?: { data?: Deferral[] } | null,
  /** The console's answer to /v1/owners/items. Missing: a row says that its owner was not read. */
  owners?: { data?: RowOwner[] } | null,
  /** Goal Q: the console's answer to /v1/audit/decided. Missing: the drawer says the log was not read. */
  decided?: { data?: Decided[] } | null,
): CardFacts & { checked: boolean } {
  const standing = new Map((deferrals?.data ?? []).map((d) => [d.key, d]));
  const scanned = p.servers.filter((s) => s.operation);
  // Some scanned, some not: the scanned ones count, but nothing is green until every server was scanned.
  const unscanned = p.servers.length - scanned.length;
  const checked = scanned.length > 0;
  const all = checked && unscanned === 0;
  const rest = unscanned ? ` · ${plural(unscanned, 'server')} not checked` : '';
  // A failed patch is not installed: that server is behind too.
  const behind = scanned.filter((s) => s.missing > 0 || s.failed > 0).length;
  const security = Math.max(0, ...scanned.map((s) => s.security));
  const restart = scanned.filter((s) => s.restartPending > 0).length;
  const failed = scanned.filter((s) => s.failed > 0).length;
  const tone = (bad: boolean): Tone => (bad ? 'warn' : all ? 'ok' : 'plain');
  const tiles: Fact[] = [
    {
      id: 'behind',
      label: 'Servers behind',
      icon: checked ? 'servers' : 'notChecked',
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
      icon: checked ? 'patch' : 'notChecked',
      value: checked ? String(p.patches) : '—',
      tone: checked ? tone(p.patches > 0) : 'plain',
      note: !checked ? NOT_CHECKED : `Up to ${plural(security, 'security patch')} on one server${rest}`,
    },
    {
      id: 'restart',
      label: 'Restart pending',
      icon: checked ? 'restart' : 'notChecked',
      value: checked ? String(restart) : '—',
      tone: checked ? tone(restart + failed > 0) : 'plain',
      note: !checked
        ? NOT_CHECKED
        : failed
          ? `${plural(failed, 'server')} with a failed patch`
          : restart
            ? 'Patches are installed; they take effect after a restart. A restart needs its own approval (not in this demo).'
            : `No server waits${rest}`,
    },
    {
      id: 'due',
      label: 'Next install',
      icon: 'due',
      value: dueIn(p.due, now),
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
          s.failed && s.missing ? `${plural(s.missing, 'patch')} missing` : '',
          s.operation === 'Install' ? 'Installed' : 'Scanned',
        ]
          .filter(Boolean)
          .join(' · '),
    badge: !s.operation
      ? { text: NOT_CHECKED, tone: 'plain' }
      : s.failed
        ? { text: `${plural(s.failed, 'patch')} failed`, tone: 'danger' }
        : s.missing
          ? {
              text: `${plural(s.missing, 'patch')} missing${s.security ? ` · ${s.security} security` : ''}`,
              tone: 'warn',
            }
          : { text: 'Up to date', tone: 'ok' },
    ...(s.operation && s.at ? { at: s.at } : {}),
    explain: serverRow(s, installOffered(p)),
  }));
  const by = readIntelList(p.intel);
  const ownerOf = owners?.data ? new Map(owners.data.map((o) => [o.key, o.owner])) : null;
  // When the oldest read of the servers that miss a patch ended.
  const readAt = (names: string[]) =>
    p.servers
      .filter((s) => names.includes(s.server) && s.at)
      .map((s) => s.at!)
      .sort()[0];
  const patches: Row[] = p.missing.map((m) => {
    const intel = intelOfCves(m.cves, by);
    const summary = intelSummary(intel);
    // Installed on the servers that miss it: "affected here" is yes when a server is named, else not known.
    const evidence = {
      affected: m.servers.length ? ('yes' as const) : ('unknown' as const),
      severity: m.severity,
      intel,
    };
    const call: CallAnswer | null = callFor(evidence);
    // Goal I: a deferral on this row, read against the evidence the row has now. It never changes the call word.
    const key = deferKey(m);
    const kept = standing.get(key);
    const said = kept ? deferralState(kept, now, evidence) : null;
    const deferText =
      !kept || !said
        ? ''
        : said.state === 'standing'
          ? `Deferred until ${kept.until.slice(0, 10)} by ${kept.recordedBy}: ${kept.reason}`
          : said.words;
    const read = readAt(m.servers);
    // A row with no CVE number has no history to look for: no section at all.
    const seen = !m.cves.length
      ? undefined
      : decided?.data
        ? decidedFor(decided.data, { pkg: m.name, cves: m.cves })
        : null;
    const review = reviewOf(reviewKey('patch', `${m.name}@${m.version}`), `${m.name} ${m.version}`, {
      answered: true,
      shownOn: m.servers,
      severity: m.severity,
      intel,
      ...(m.restart === undefined ? {} : { restart: m.restart }),
      ...(read ? { readAt: read } : {}),
    });
    const owner = !ownerOf
      ? 'Owner not read'
      : ownerOf.get(review.key)
        ? `Owner: ${ownerOf.get(review.key)}`
        : 'No owner picked here';
    return {
      id: `${m.name} ${m.version}`,
      title: `${m.name} ${m.version}`,
      review,
      ...(seen === undefined ? {} : { seen }),
      text: [
        deferText,
        VERDICT_WORDS[review.verdict],
        owner,
        seenWords(seen ?? []),
        m.servers.join(', '),
        m.cves.join(', '),
        summary,
        call ? callLine(call) : '',
      ]
        .filter(Boolean)
        .join(' · '),
      badge: {
        text: m.severity || (m.security ? 'Security' : 'Other'),
        tone: SEVERITY[m.severity] ?? 'plain',
      },
      ...(call ? { call: call.call } : {}),
      ...(m.servers.length ? { listen: { pkg: m.name, servers: m.servers, cves: m.cves } } : {}),
      ...(kept && said ? { deferState: said.state } : {}),
      defer: {
        key,
        label: `${m.name} ${m.version}`,
        evidence,
        canDefer: call?.call === 'defer',
        ...(kept && said ? { standing: { id: kept.id, state: said.state, words: deferText } } : {}),
      },
      explain: findingRow(m, installOffered(p), { call, intel: summary }),
    };
  });
  // Goal G M3: the Patch-now rows, grouped by where each server is and whether a restart is needed. A plan, not a measurement.
  const where = { account: p.scope?.account ?? 'not known', region: p.scope?.region ?? 'not known' };
  const planRows: PlanRow[] = p.missing.flatMap((m, i) =>
    patches[i].call === 'patch-now'
      ? [
          {
            id: patches[i].id,
            servers: m.servers.map((name) => ({ ...where, name })),
            restart: (m.restart === true ? 'yes' : m.restart === false ? 'no' : 'unknown') as RestartNeed,
          },
        ]
      : [],
  );
  const plan = restartGroups(planRows);
  const groups: Row[] = plan.groups.map((g, i) => ({
    id: `group-${i + 1}`,
    title: `Group ${i + 1}: ${g.servers.join(', ')}`,
    text: [
      `${g.account} · ${g.region}`,
      `Rows: ${g.rows.join('; ')}`,
      g.deadline ? `Earliest deadline ${g.deadline.slice(0, 10)}` : 'No deadline recorded',
    ].join(' · '),
    badge: { text: NEED_WORDS[g.restart], tone: g.restart === 'yes' ? 'warn' : 'plain' },
    follows: 'patch-now' as const, // derived from the Patch-now rows only, so it follows that filter
  }));
  if (p.patches > p.missing.length)
    patches.push({
      id: 'more',
      title: `…and ${p.patches - p.missing.length} more`,
      text: `The old page installs all of them. They have no call yet.${p.left ? ` ${leftOutWords(p.left)}` : ''}`,
    });
  const rhythm: Row[] = [
    timeRow('scan', 'Last scan', p.lastScanAt),
    timeRow('install', 'Last install', p.lastInstallAt),
    {
      id: 'schedule',
      title: 'Schedule',
      text: p.schedule
        ? `Scan only, ${showSchedule(p.schedule.expression)}. An install always waits for Approve.`
        : 'No weekly scan in the lab.',
    },
  ];
  return {
    checked: all,
    summary: `AWS Patch Manager, the approved patches of the AWS default list. ${p.summary}`,
    tiles,
    panels: [
      { title: 'Servers', hint: `${p.servers.length} in the lab`, rows: servers, empty: 'No server.' },
      { title: 'Rhythm', hint: 'Read only', rows: rhythm, empty: '' },
      {
        title: 'Missing patches',
        hint: all ? `${p.patches} in all` : checked ? `${p.patches} on the scanned servers` : NOT_CHECKED,
        rows: patches,
        empty: all
          ? 'Every approved patch is installed.'
          : checked
            ? `Nothing missing on the scanned servers;${rest.replace(' ·', '')}.`
            : 'Not checked: no server was scanned.',
      },
      ...(groups.length
        ? [
            {
              title: 'Proposed restart groups',
              hint: planLine(plan),
              rows: [
                ...groups,
                { id: 'plan-note', title: 'What this is', text: PLAN_NOTE, follows: 'patch-now' as const },
              ],
              empty: '',
            },
          ]
        : []),
    ],
    running: !!p.job,
    ...(patches.some((r) => r.call)
      ? { callNote: [intelAgeLine(p.intelSources), CALL_LIMITS, INPUT_FILTERED] }
      : {}),
    ...(p.servers.length ? {} : { empty: 'No lab server is running. Nothing to patch.' }),
  };
}

/** The page offers install only when every server has a scan and there is something to install. */
export const installOffered = (p: Patching): boolean => p.servers.every((s) => s.operation) && !!p.patches;

/** The Patching buttons (M5, slice 1). A scan only reads. An install waits for a manager who did not ask, and the
 * bridge refuses it when the list of patches changed since this page read it (`set`). */
export function patchingCommands(p: Patching): CardCommand[] {
  if (!p.servers.length) return [];
  const scan: CardCommand = {
    id: 'patch-scan',
    title: 'Scan now',
    action: 'operations.patch-scan',
    input: {},
    said: 'Scan started. This page follows it.',
  };
  if (!installOffered(p)) return [scan];
  const install = (restart: boolean): CardCommand => ({
    id: restart ? 'patch-install-restart' : 'patch-install',
    title: restart ? 'Ask to install and restart' : 'Ask to install',
    action: 'operations.patch-install',
    input: { set: p.set, restart },
    said: 'Asked. A manager who did not ask decides, in Approvals.',
    ends: 'asked',
  });
  return [scan, install(false), install(true)];
}
