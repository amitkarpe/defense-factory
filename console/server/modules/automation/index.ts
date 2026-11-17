// The Automation module (docs/foundation/M2.md, slice 1): each fix type with its earned record, and the fleet
// settings, from the lab's log. The old Earned and Fleet cards stay as they are.
// The commands (M3 slice 5, LIVE in M5 slice 6): promote or stop a fix type, and a fleet setting. One person
// asks; a second person (a manager) decides.
// The record, the settings and their words are the old cards' own functions, from app/src/core.
import type { FixState, FixTypeRow, FleetRow, PromoteRow } from '../../../contract/automation.ts';
import {
  CLEAN_FIXES,
  CLEAN_RUNS,
  DEFAULT_LIMIT,
  earnedRecord,
  FIX_TYPES,
  MAX_LIMIT,
  openAutoRuns,
  recordText,
  type TypeRecord,
} from '../../../../app/src/core/earned.ts';
import {
  batchSizeProblem,
  fleetSettings,
  windowProblem,
  windowText,
  type FleetNote,
  type RestartWindow,
} from '../../../../app/src/core/fleet.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { plural } from '../../../../app/src/core/plural.ts';
import { learnedTiming, timingLine } from '../../../../app/src/core/timing.ts';
import { Refusal } from '../../kernel/auth.ts';
import type { Reader } from '../../kernel/db.ts';
import { requestsOf, type RequestView } from '../../kernel/journal.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import type { OperationCommand, Provider, ServerModule } from '../../kernel/module.ts';
import { AUTOMATION_ACTIONS } from './actions.ts';
import { logSource, type Source } from '../audit/api.ts';

export { AUTOMATION_ACTIONS };

const STATES: Record<FixState, string> = {
  promoted: 'Runs with no Approve',
  ready: 'Clean record',
  earning: 'Earning',
  never: 'Always waits for Approve',
};
const stateOf = (t: TypeRecord): FixState =>
  t.promoted ? 'promoted' : t.never ? 'never' : t.clean ? 'ready' : 'earning';

/** The old card's sample record: the package type has a clean record, the others have none (sampleOps.ts). */
function sampleRecord(): TypeRecord[] {
  return FIX_TYPES.map((info) => {
    const clean = info.id === 'package';
    return {
      ...info,
      streak: clean ? CLEAN_FIXES + 1 : 0,
      streakRuns: clean ? CLEAN_RUNS : 0,
      open: 0,
      fixes: clean ? 8 : 0,
      runs: clean ? 3 : 0,
      failures: 0,
      rollbacks: 0,
      agreed: clean ? 6 : 0,
      disagreed: 0,
      clean,
    };
  });
}

/** The rows of the fix types. `sample`: the words of the old card in sample mode. */
export function typeRows(entries: LedgerEntry[], sample: boolean, now = new Date()): FixTypeRow[] {
  const types = sample ? sampleRecord() : earnedRecord(entries, now);
  const timings = sample ? [] : learnedTiming(entries);
  return types.map((t, order) => {
    const state = stateOf(t);
    const toward =
      state === 'earning' ? ` ${Math.min(t.streak, CLEAN_FIXES)} of ${CLEAN_FIXES} fixes in a row.` : '';
    return {
      id: t.id,
      order,
      name: t.name,
      what: t.what,
      terms: t.terms,
      never: t.never,
      state,
      stateText: STATES[state],
      streak: t.streak,
      record: `${recordText(t, sample)}${toward}`,
      allTime:
        `${plural(t.fixes, 'fix')} in ${plural(t.runs, 'run')} · ${plural(t.failures, 'run')} did not complete · ` +
        plural(t.rollbacks, 'roll-back'),
      timing: sample ? 'No scanner runs on sample data.' : timingLine(t.id, timings),
      promoted: t.promoted
        ? `Promoted ${t.promoted.at} by ${t.promoted.who}. At most ${plural(t.promoted.limit, t.unit)} in one run.`
        : '',
      demoted:
        t.demoted && !t.promoted ? `Demoted ${t.demoted.at} by ${t.demoted.who}. ${t.demoted.why}` : '',
    };
  });
}

/** The two fleet settings, and the newest line of the log that set each one. */
export function fleetRows(entries: LedgerEntry[], mode: LedgerEntry['mode']): FleetRow[] {
  const now = fleetSettings(entries, mode);
  const lines = entries.filter(
    (e) => e.kind === 'fleet-setting' && e.mode === mode && !e.imported && e.fleet,
  );
  const size = lines.find((e) => e.fleet?.batchSize === now.batchSize);
  const window = lines.find(
    (e) => e.fleet && 'window' in e.fleet && JSON.stringify(e.fleet.window) === JSON.stringify(now.window),
  );
  const row = (
    id: FleetRow['id'],
    order: number,
    setting: string,
    value: string,
    line?: LedgerEntry,
    saved: Pick<FleetRow, 'batchSize' | 'window'> = {},
  ) => ({
    id,
    order,
    setting,
    value,
    who: line?.who ?? 'Default',
    at: line?.at ?? '',
    ...saved,
  });
  return [
    row('batch', 0, 'Batch size', `${plural(now.batchSize, 'server')} at a time`, size, {
      batchSize: now.batchSize,
    }),
    row('window', 1, 'Restart window', windowText(now.window), window, { window: now.window }),
  ];
}

/**
 * The two lists, on one log. The kernel keeps the rows of one revision. The record also follows the clock: an
 * automatic run with no result breaks it after three hours (earnedRecord). So the revision of the fix types also
 * counts the runs that are still open: when one passes its three hours, the count changes, and the rows are new.
 */
export function automationLists(source: Source, live: boolean, now: () => Date = () => new Date()) {
  const entries = (read: Reader) => source.entries(read);
  const types: ListDef<FixTypeRow> = {
    rev: (read) =>
      live ? `${source.rev(read)}:${openAutoRuns(entries(read), now()).length}` : source.rev(read),
    rows: (read) => typeRows(entries(read), !live, now()),
    id: (row) => row.id,
    sorts: { order: (row) => row.order, name: (row) => row.name, streak: (row) => row.streak },
    defaultSort: { sort: 'order', order: 'asc' },
    filters: { state: (row) => row.stateText },
  };
  const fleet: ListDef<FleetRow> = {
    rev: (read) => source.rev(read),
    rows: (read) => fleetRows(entries(read), live ? 'LAB' : 'MOCK'),
    id: (row) => row.id,
    sorts: { order: (row) => row.order },
    defaultSort: { sort: 'order', order: 'asc' },
    filters: {},
  };
  return { types, fleet };
}

// ---------- The second look (M3 slice 5, LIVE in M5 slice 6): promote or stop a fix type, a fleet setting ----------
// Each posts its one bridge route of the closed list, as the manager who decided. The bridge keeps its own rules
// (a clean record to promote, only a promoted type to stop) and writes the log line, which these lists read.

const ASKS = {
  promote: 'automation.promote',
  demote: 'automation.demote',
  fleet: 'automation.fleet',
} as const;
type Ask = keyof typeof ASKS;
const REQUEST_STATES: Record<string, string> = {
  asked: 'Waits for a second person',
  approved: 'Approved',
  started: 'Running',
  done: 'Done',
  failed: 'Did not work',
  unknown: 'Result not known',
};
const fieldsOf = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
const typeOf = (raw: unknown): string => {
  const t = FIX_TYPES.find((r) => r.id === raw);
  if (!t) throw new Refusal(400, 'Name a fix type.');
  return t.id;
};
const decided = {
  kind: 'operation',
  approve: 'automation.decide',
  modes: ['MOCK', 'LIVE'],
} as const;

/** Promote a fix type: from then on its fixes start with no Approve, at most `limit` at a time. */
export const promote: OperationCommand<{ type: string; limit: number }> = {
  ...decided,
  action: ASKS.promote,
  input: (raw) => {
    const f = fieldsOf(raw);
    const type = typeOf(f.type);
    if (FIX_TYPES.find((t) => t.id === type)?.never)
      throw new Refusal(400, 'This fix type always waits for Approve.');
    const limit = f.limit === undefined ? DEFAULT_LIMIT : f.limit;
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT)
      throw new Refusal(400, `The limit is 1 to ${MAX_LIMIT}.`);
    return { type, limit };
  },
  target: (input) => `type:${input.type}`,
  operation: 'earned-promote',
};
/** Stop a promoted fix type: its fixes wait for Approve again. */
export const demote: OperationCommand<{ type: string; reason: string }> = {
  ...decided,
  action: ASKS.demote,
  input: (raw) => {
    const f = fieldsOf(raw);
    const reason = typeof f.reason === 'string' ? f.reason.trim().slice(0, 80) : '';
    return { type: typeOf(f.type), reason };
  },
  target: (input) => `type:${input.type}`,
  operation: 'earned-demote',
};
/** One fleet setting: the batch size, or the restart window (null: no window). */
export const fleet: OperationCommand<FleetNote> = {
  ...decided,
  action: ASKS.fleet,
  input: (raw) => {
    const f = fieldsOf(raw);
    const size = 'batchSize' in f,
      window = 'window' in f;
    if (size === window) throw new Refusal(400, 'Change one setting: the batch size or the window.');
    const problem = size ? batchSizeProblem(f.batchSize) : windowProblem(f.window);
    if (problem) throw new Refusal(400, problem);
    if (size) return { batchSize: f.batchSize as number };
    const w = f.window as RestartWindow | null;
    return { window: w && { start: w.start, end: w.end } };
  },
  target: (input) => ('batchSize' in input ? 'fleet:batch' : 'fleet:window'),
  operation: 'fleet-set',
};
export const AUTOMATION_COMMANDS = [promote, demote, fleet];

/** MOCK: nothing leaves this Mac. The sample's own rules; the answer carries what changed, for the lists. */
export const MOCK_PROVIDER: Provider = {
  'earned-promote': {
    apply: (input) => {
      const i = input as { type: string; limit: number };
      if (!sampleRecord().find((t) => t.id === i.type)?.clean)
        return Promise.reject(new Error('This fix type has no clean record yet.'));
      return Promise.resolve({ ok: true, ...i });
    },
  },
  'earned-demote': { apply: (input) => Promise.resolve({ ok: true, ...(input as object) }) },
  'fleet-set': { apply: (input) => Promise.resolve({ ok: true, ...(input as object) }) },
};

const nameOf = (type: string): string => FIX_TYPES.find((t) => t.id === type)?.name ?? type;
/** The limit written with the ask, as the requests list and the type's row say it. */
const limitOf = (r: RequestView): number => {
  const input = r.input as { limit?: unknown } | null;
  return typeof input?.limit === 'number' ? input.limit : DEFAULT_LIMIT;
};
const what = (ask: Ask, r: RequestView): string => {
  const type = nameOf(r.target.replace(/^type:/, ''));
  if (ask === 'promote') return `Promote: ${type} (up to ${plural(limitOf(r), 'server')})`;
  if (ask === 'demote') return `Stop: ${type}`;
  return r.target === 'fleet:batch' ? 'Fleet: batch size' : 'Fleet: restart window';
};
export const promoteRows = (requests: [Ask, RequestView][]): PromoteRow[] =>
  requests.map(([ask, r]) => ({
    id: `${ask}.${r.id}`,
    ask,
    type: r.target.replace(/^(type|fleet):/, ''),
    name: what(ask, r),
    askedBy: r.askedBy,
    askedAt: r.askedAt,
    state: r.state,
    stateText: REQUEST_STATES[r.state] ?? r.state,
    decidedBy: r.decidedBy ?? '',
  }));

/** MOCK: the done requests on top of the sample, newest first: a promotion or a stop shows on its type. */
function withPromotions(rows: FixTypeRow[], done: [Ask, RequestView][]): FixTypeRow[] {
  return rows.map((row) => {
    const last = done.find(([ask, r]) => ask !== 'fleet' && r.target === `type:${row.id}`);
    if (!last) return row;
    const [ask, r] = last;
    const by = `${r.askedBy} asked, ${r.decidedBy} decided.`;
    return ask === 'promote'
      ? {
          ...row,
          state: 'promoted',
          stateText: STATES.promoted,
          promoted: `Promoted by a second look: ${by} The limit is up to ${plural(limitOf(r), 'server')} in one run.`,
        }
      : row.state === 'promoted' || row.state === 'ready'
        ? {
            ...row,
            state: 'ready',
            stateText: STATES.ready,
            promoted: '',
            demoted: `Stopped by a second look: ${by}`,
          }
        : row;
  });
}
/** MOCK: a fleet setting of a done request on top of the sample's. */
function withSettings(rows: FleetRow[], done: [Ask, RequestView][]): FleetRow[] {
  return rows.map((row) => {
    const last = done.find(([ask, r]) => ask === 'fleet' && r.target === `fleet:${row.id}`);
    if (!last) return row;
    const note = last[1].result as FleetNote;
    const value =
      row.id === 'batch'
        ? `${plural(note.batchSize ?? 0, 'server')} at a time`
        : windowText(note.window ?? null);
    return {
      ...row,
      value,
      who: `${last[1].askedBy}, approved by ${last[1].decidedBy}`,
      at: last[1].askedAt,
      ...(row.id === 'batch'
        ? { batchSize: note.batchSize ?? row.batchSize }
        : { window: note.window ?? null }),
    };
  });
}

/** The restart window now, for another module that words a gate (Goal 42, slice 4.4: the Approvals page). LIVE: the
 * log's newest line. MOCK: a done fleet request of the console on top of the sample, as the Fleet list shows it. */
function fleetWindow(
  entries: LedgerEntry[],
  mode: LedgerEntry['mode'],
  done: RequestView[] = [],
): RestartWindow | null {
  const overlay = done
    .filter((r) => r.state === 'done' && r.target === 'fleet:window')
    .map((r): [Ask, RequestView] => ['fleet', r]);
  return withSettings(fleetRows(entries, mode), overlay).find((row) => row.id === 'window')?.window ?? null;
}

/** The same window for another module (Goal 42, slice 4.4). This module owns the fleet request, so it reads it here;
 * the caller reads only the answer. A GET changes nothing. */
export function windowFor(read: Reader, mode: LedgerEntry['mode']): RestartWindow | null {
  let entries: LedgerEntry[] = [];
  try {
    entries = logSource(mode === 'LAB' ? 'LIVE' : 'MOCK').entries(read);
  } catch {
    // A log that cannot be read leaves no window here. The bridge still refuses a restart outside it; this page
    // never turns a read of another module into a 500.
  }
  return fleetWindow(entries, mode, requestsOf(read, ASKS.fleet));
}

/** LIVE: the lines that the Audit module keeps in the database (M3 slice 3). `now`: the clock, for a test. */
export function automationModule(now?: () => Date): ServerModule {
  return {
    id: 'automation',
    actions: AUTOMATION_ACTIONS,
    commands: AUTOMATION_COMMANDS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const { types, fleet } = automationLists(logSource(kit.mode), live, now);
      const asked = (read: Reader): [Ask, RequestView][] =>
        (Object.keys(ASKS) as Ask[])
          .flatMap((ask) => kit.requests(read, ASKS[ask]).map((r): [Ask, RequestView] => [ask, r]))
          .sort(([, a], [, b]) => b.seq - a.seq);
      const done = (read: Reader) => asked(read).filter(([, r]) => r.state === 'done');
      const revOf = (rows: [Ask, RequestView][]) => rows.map(([, r]) => `${r.id}.${r.state}`).join();
      // LIVE: the bridge writes the log line, and the lists read the log. MOCK: the done requests show on the sample.
      const shown: ListDef<FixTypeRow> = live
        ? types
        : {
            ...types,
            rev: (read) => `${types.rev(read)}:${revOf(asked(read))}`,
            rows: (read) => withPromotions([...types.rows(read)], done(read)),
          };
      const settings: ListDef<FleetRow> = live
        ? fleet
        : {
            ...fleet,
            rev: (read) => `${fleet.rev(read)}:${revOf(asked(read))}`,
            rows: (read) => withSettings([...fleet.rows(read)], done(read)),
          };
      listRoutes(kit, '/v1/automation/types', 'automation.read', shown);
      listRoutes(kit, '/v1/automation/fleet', 'automation.read', settings);
      listRoutes(kit, '/v1/automation/requests', 'automation.read', {
        rev: (read) => revOf(asked(read)),
        rows: (read) => promoteRows(asked(read)),
        id: (row) => row.id,
        sorts: { askedAt: (row) => row.askedAt, name: (row) => row.name },
        defaultSort: { sort: 'askedAt', order: 'desc' },
        filters: { state: (row) => row.stateText },
      });
    },
  };
}
