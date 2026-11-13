// The Automation module (docs/foundation/M2.md, slice 1): each fix type with its earned record, and the fleet
// settings, from the lab's log. It reads, and it has no command. The old Earned and Fleet cards stay as they are.
// The record, the settings and their words are the old cards' own functions, from app/src/core.
import type { FixState, FixTypeRow, FleetRow } from '../../../contract/automation.ts';
import {
  CLEAN_FIXES,
  CLEAN_RUNS,
  earnedRecord,
  FIX_TYPES,
  openAutoRuns,
  recordText,
  type TypeRecord,
} from '../../../../app/src/core/earned.ts';
import { fleetSettings, windowText } from '../../../../app/src/core/fleet.ts';
import { foldLog, type LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { plural } from '../../../../app/src/core/plural.ts';
import { learnedTiming, timingLine } from '../../../../app/src/core/timing.ts';
import { namedActions } from '../../kernel/auth.ts';
import { listRoutes, type ListDef } from '../../kernel/list.ts';
import type { ServerModule } from '../../kernel/module.ts';
import { logSource, type Source } from '../audit/api.ts';

/** As the old cards: everyone who can open the page on this Mac may read them. */
export const AUTOMATION_ACTIONS = namedActions({ read: ['automation.read'], write: [] });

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
  const row = (id: FleetRow['id'], order: number, setting: string, value: string, line?: LedgerEntry) => ({
    id,
    order,
    setting,
    value,
    who: line?.who ?? 'Default',
    at: line?.at ?? '',
  });
  return [
    row('batch', 0, 'Batch size', `${plural(now.batchSize, 'server')} at a time`, size),
    row('window', 1, 'Restart window', windowText(now.window), window),
  ];
}

/**
 * The two lists, on one log. The kernel keeps the rows of one revision. The record also follows the clock: an
 * automatic run with no result breaks it after three hours (earnedRecord). So the revision of the fix types also
 * counts the runs that are still open: when one passes its three hours, the count changes, and the rows are new.
 */
export function automationLists(source: Source, live: boolean, now: () => Date = () => new Date()) {
  let folded = { rev: '', entries: [] as LedgerEntry[] };
  const entries = () => {
    const rev = source.rev();
    if (folded.rev !== rev || !rev) folded = { rev, entries: foldLog(source.text()) };
    return folded.entries;
  };
  const types: ListDef<FixTypeRow> = {
    rev: () => (live ? `${source.rev()}:${openAutoRuns(entries(), now()).length}` : source.rev()),
    rows: () => typeRows(entries(), !live, now()),
    id: (row) => row.id,
    sorts: { order: (row) => row.order, name: (row) => row.name, streak: (row) => row.streak },
    defaultSort: { sort: 'order', order: 'asc' },
    filters: { state: (row) => row.stateText },
  };
  const fleet: ListDef<FleetRow> = {
    rev: () => source.rev(),
    rows: () => fleetRows(entries(), live ? 'LAB' : 'MOCK'),
    id: (row) => row.id,
    sorts: { order: (row) => row.order },
    defaultSort: { sort: 'order', order: 'asc' },
    filters: {},
  };
  return { types, fleet };
}

/** `env`: where the lab's log is, read in LIVE only, as in the Audit module. `now`: the clock, for a test. */
export function automationModule(
  env: Record<string, string | undefined> = process.env,
  now?: () => Date,
): ServerModule {
  return {
    id: 'automation',
    actions: AUTOMATION_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const { types, fleet } = automationLists(logSource(kit.mode, env), live, now);
      listRoutes(kit, '/v1/automation/types', 'automation.read', types);
      listRoutes(kit, '/v1/automation/fleet', 'automation.read', fleet);
    },
  };
}
