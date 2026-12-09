// The Overview module: the console's home page, in one answer. It only reads, and it only uses what the other
// modules give in their api.ts: the log (Audit), the record and the settings (Automation), the sample notices
// (Notice), the sample resources (Estate) and the people (People). MOCK: their sample data. LIVE: the console's copy of the lab's log (M3 slice 3) and the people file, read-only.
import type { LabNow, Overview } from '../../../contract/overview.ts';
import { foldSteps, type AgentEvent } from '../../../../app/src/core/agentsteps.ts';
import { openClocks } from '../../../../app/src/core/critical.ts';
import { CLEAN_FIXES } from '../../../../app/src/core/earned.ts';
import { stillSummary } from '../../../../app/src/core/still.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { HIDDEN_ERROR, namedActions, READER } from '../../kernel/auth.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { logSource } from '../audit/api.ts';
import { fleetRows, typeRows } from '../automation/api.ts';
import { estateSample } from '../estate/api.ts';
import { readNotice, sampleNotices } from '../notice/api.ts';
import { peopleNow } from '../people/api.ts';

export const OVERVIEW_ACTIONS = namedActions({ read: ['overview.read'], write: [] });

const DAY = 24 * 3600_000;
/** Fix runs: a run of fixes that a person approved, and a patch install. A run that failed still counts as a run. */
const RUNS = new Set(['approved', 'patched']);
const LABELS: Record<string, string> = {
  drop: 'Notices read',
  approved: 'Fix runs approved',
  patched: 'Patch installs',
  'patch-scan': 'Patch scans',
  'rule-check': 'Rule checks',
  'cost-check': 'Cost checks',
  explained: 'AI explanations',
  handled: 'Handled before',
  declined: 'Declined',
};
/** The day of a time, in Singapore. */
const sgDay = (ms: number): string => new Date(ms + 8 * 3600_000).toISOString().slice(0, 10);

/**
 * The part of the answer that comes from the log. The 7 and 30 days end now in LIVE, so a quiet log shows quiet
 * days; in MOCK they end at the newest line, because the sample log has fixed dates.
 */
export function fromLog(entries: LedgerEntry[], live: boolean, now = new Date()) {
  let newest = 0;
  for (const e of entries) {
    const t = Date.parse(e.at);
    if (t > newest) newest = t; // a loop, not Math.max(...): a big log would overflow the call stack
  }
  const end = live ? now.getTime() : newest;
  const week = (kinds: (k: string) => boolean) => {
    let value = 0;
    let before = 0;
    for (const e of entries) {
      if (!kinds(e.kind)) continue;
      const age = end - Date.parse(e.at);
      if (age >= 0 && age < 7 * DAY) value += 1;
      else if (age >= 7 * DAY && age < 14 * DAY) before += 1;
    }
    return { value, before };
  };
  const days = end ? Array.from({ length: 30 }, (_, i) => sgDay(end - (29 - i) * DAY)) : [];
  const trend = new Map(days.map((day) => [day, { day, read: 0, runs: 0 }]));
  const kinds = new Map<string, number>();
  for (const e of entries) {
    const at = Date.parse(e.at);
    const point = Number.isNaN(at) || at > end ? undefined : trend.get(sgDay(at));
    if (!point) continue; // the bars count the same 30 days as the chart
    kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
    if (e.kind === 'drop') point.read += 1;
    if (RUNS.has(e.kind)) point.runs += 1;
  }
  const types = typeRows(entries, !live, now).map((t) => ({
    id: t.id,
    name: t.name,
    state: t.state,
    stateText: t.stateText,
    streak: t.streak,
    needed: CLEAN_FIXES,
  }));
  const [batch, window] = fleetRows(entries, live ? 'LAB' : 'MOCK');
  return {
    asOf: end ? new Date(end).toISOString() : '',
    lines: entries.length,
    read: week((k) => k === 'drop'),
    runs: week((k) => RUNS.has(k)),
    declined: week((k) => k === 'declined'),
    trend: [...trend.values()],
    byKind: [...kinds]
      .map(([kind, n]) => ({ kind, label: LABELS[kind] ?? kind, n }))
      .sort((a, b) => b.n - a.n || a.kind.localeCompare(b.kind)),
    types,
    fleet: { batch: batch.value, window: window.value },
  };
}

export function overviewOf(
  entries: LedgerEntry[],
  live: boolean,
  people: number,
  now = new Date(),
): Overview {
  const log = fromLog(entries, live, now);
  const notices = live ? [] : sampleNotices().map((f) => readNotice(f.name, f.text));
  const waiting = notices
    .filter((n) => n.state === 'person')
    .map((n) => ({ id: n.id, why: n.problems[0]?.replace(`${n.id}: `, '') ?? '' }));
  const need = new Map<string, number>();
  for (const r of live ? [] : estateSample())
    if (r.finding !== 'Compliant') need.set(r.account, (need.get(r.account) ?? 0) + 1);
  const accounts = [...need]
    .map(([account, n]) => ({ account, n }))
    .sort((a, b) => b.n - a.n || a.account.localeCompare(b.account))
    .slice(0, 5);
  const earning = log.types.filter((t) => t.state !== 'never');
  return {
    asOf: log.asOf,
    lines: log.lines,
    people,
    tiles: {
      read: log.read,
      runs: log.runs,
      declined: log.declined,
      clean: {
        value: earning.filter((t) => t.state === 'ready' || t.state === 'promoted').length,
        of: earning.length,
      },
      person: { value: waiting.length },
    },
    trend: log.trend,
    byKind: log.byKind,
    types: log.types,
    accounts,
    waiting,
    fleet: log.fleet,
    // Goal AA (#617): the open critical notices, the least time left first. In MOCK the sample log has no lab notice, so none.
    due: openClocks(entries, now).map((c) => {
      const open = [c.reply, c.fix].filter((p) => !p.doneAt);
      const soon = open.some((p) => Date.parse(p.due) - now.getTime() < 24 * 3600_000);
      return {
        dropId: c.dropId,
        file: c.file,
        reply: c.reply.text,
        fix: c.fix.text,
        state: open.some((p) => p.state === 'overdue')
          ? ('overdue' as const)
          : soon
            ? ('soon' as const)
            : ('open' as const),
        from: c.from ?? '',
      };
    }),
    // The 90 days end now in LIVE, and at the newest line in MOCK (the sample log has fixed dates).
    still: (({ goneIds: _ids, ...s }) => s)(
      stillSummary(entries, live || !log.asOf ? now : new Date(log.asOf)),
    ),
  };
}

export function overviewModule(
  env: Record<string, string | undefined> = process.env,
  now = () => new Date(),
): ServerModule {
  return {
    id: 'overview',
    actions: OVERVIEW_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const source = logSource(kit.mode);
      // The log is folded once for each revision. MOCK keeps the whole answer for it (its dates are fixed); LIVE
      // works the answer out on each request, because its 7 and 30 days and the clean record follow the clock.
      let fold: { rev: string; entries: LedgerEntry[]; answer?: Overview } | undefined;
      kit.get('/v1/overview/summary', 'overview.read', (c) => {
        const rev = source.rev(c.var.read);
        const people = peopleNow(kit.mode, env).length;
        if (fold?.rev !== rev) fold = { rev, entries: source.entries(c.var.read) };
        const answer = live
          ? overviewOf(fold.entries, true, people, now())
          : (fold.answer ??= overviewOf(fold.entries, false, people));
        return c.json({ ...answer, people });
      });
      // The lab and its AI agent (M5 slice 6): the bridge's health and the agent's recent steps. It reads only.
      kit.get('/v1/overview/lab', 'overview.read', async (c) => {
        if (!live || !c.var.bridge)
          return c.json({
            health: null,
            steps: [],
            words: 'Sample data: no lab and no AI agent here.',
          } satisfies LabNow);
        const h = (await c.var.bridge.health().catch(() => null)) as Record<string, unknown> | null;
        const events = await c.var.bridge.agentEvents().catch(() => []);
        const word = (v: unknown) => (typeof v === 'string' ? v : '');
        // A failed step's note holds the error's words (they can hold a file path): a signed-out reader gets none.
        const reader = c.var.actor.role === READER.role;
        return c.json({
          health: h
            ? {
                region: word(h.region),
                role: word(h.role),
                approval: word(h.approval),
                approver: word(h.approver),
                commandsSent: Number(h.commandsSent) || 0,
              }
            : null,
          steps: foldSteps(events as AgentEvent[]).map((r) => ({
            what: r.what,
            step: r.step,
            state: r.state,
            seconds: r.seconds ?? null,
            note: reader && r.state === 'failed' ? HIDDEN_ERROR : r.note,
          })),
          words: h ? '' : 'The bridge on this Mac does not answer.',
        } satisfies LabNow);
      });
    },
  };
}
