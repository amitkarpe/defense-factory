// MOCK: 12,000 generated lines, as the text of a log file. They go through the same fold as the lab's log.
// Every line says mode MOCK: nothing here can be taken for a lab line. Nothing is read from disk.
import {
  foldLog,
  NO_APPROVAL,
  type EntryKind,
  type LedgerEntry,
  type LogLine,
} from '../../../../app/src/core/ledger.ts';
import { plural } from '../../../../app/src/core/plural.ts';
import type { Reader } from '../../kernel/db.ts';
import { requestLines, sampleLog } from '../operations/api.ts';
import type { Source } from './source.ts';

export const MOCK_LINES = 12_000;
/** The format name of a mock export. It is not the real one, so the old import refuses the file. */
export const MOCK_FORMAT = 'defense-factory-memory-mock';

const PEOPLE = ['Ben Tan', 'Asha Rao', 'Mei Lin', 'Dev Kumar'];
/** The checks that a timer starts. Their writer has a comma in its name, as in the lab's log. */
const TIMED: ReadonlySet<EntryKind> = new Set<EntryKind>(['patch-scan', 'rule-check', 'cost-check']);
export const ITSELF = 'Defense Factory, by itself';
const PACKAGES = ['openssl', 'curl', 'glibc', 'kernel', 'sudo', 'bind', 'nginx', 'python3'];
const servers = (n: number): string => plural((n % 4) + 1, 'server');
const pkg = (n: number): string => PACKAGES[(n >> 3) % PACKAGES.length];
const WORK: [kind: EntryKind, what: (n: number) => string, outcome: (n: number) => string][] = [
  ['drop', (n) => `advisory-${n}.csv`, (n) => `Read. A fix is needed on ${servers(n)}.`],
  ['approved', (n) => `${pkg(n)} on ${servers(n)}`, (n) => `Fixed on ${servers(n)}.`],
  ['patch-scan', () => 'Patch scan of 6 servers', (n) => `Missing patches on ${servers(n)}.`],
  [
    'patched',
    (n) => `Missing patches on srv-${String(n % 40).padStart(2, '0')}`,
    () => 'Installed. Nothing is missing.',
  ],
  ['rule-check', () => 'Rules of the lab account', (n) => `Rules that failed: ${n % 5}.`],
  ['handled', (n) => `advisory-${n}.csv`, () => 'Handled before. No new task was started.'],
  ['declined', (n) => `${pkg(n)} on ${servers(n)}`, () => 'Nothing ran.'],
  ['cost-check', () => 'Things that cost money for nothing', (n) => `Found: ${n % 3}.`],
];

/**
 * The kind of line n. Fixed, with no randomness, but not even: notices come in waves and grow over the weeks, and
 * the fixes follow two days later, so the Overview's charts have a shape. Every kind still comes often.
 */
function pick(n: number): number {
  const day = n / 206; // about 206 lines a day, one every 7 minutes
  const weights = WORK.map(([kind]) =>
    kind === 'drop'
      ? 1 + day / 40 + 0.7 * Math.sin(day / 3)
      : kind === 'approved' || kind === 'patched'
        ? 1 + day / 50 + 0.6 * Math.sin((day - 2) / 3)
        : kind === 'declined'
          ? 0.5
          : 1,
  );
  let r = (((n * 2654435761) >>> 0) % 10_000) / 10_000;
  r *= weights.reduce((a, b) => a + b, 0);
  for (const [i, w] of weights.entries()) {
    if (r < w) return i;
    r -= w;
  }
  return WORK.length - 1;
}

/** The lines as a log file has them. Every fifth entry has the time of the one before it, and some have a later change. */
export function mockText(count = MOCK_LINES, start = Date.UTC(2026, 0, 1)): string {
  const lines: LogLine[] = [];
  for (let n = 1; n <= count; n += 1) {
    const [kind, what, outcome] = WORK[pick(n)];
    const at = new Date(start + (n - (n % 5 === 0 ? 1 : 0)) * 420_000).toISOString();
    const entry: LedgerEntry = {
      id: `${at}-m${String(n).padStart(5, '0')}`,
      at,
      kind,
      mode: 'MOCK',
      who: TIMED.has(kind) ? ITSELF : PEOPLE[(n * 7 + (n >> 3)) % PEOPLE.length],
      what: what(n),
      outcome: outcome(n),
      ...(NO_APPROVAL.has(kind) ? {} : { approval: 'TEST' as const }),
    };
    lines.push({ type: 'entry', entry });
    if (n % 50 === 0) {
      const ended = new Date(Date.parse(at) + 60_000).toISOString();
      lines.push({
        type: 'patch',
        id: entry.id,
        patch: { outcome: `${entry.outcome} Checked again.`, ended },
      });
    }
  }
  return lines.map((line) => JSON.stringify(line)).join('\n') + '\n';
}

/** The sample lines end at the start of today (yesterday's last minutes): today's real actions are always the newest. */
export function sampleStart(now: Date, count = MOCK_LINES): number {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return today.getTime() - (count + 1) * 420_000;
}

/** What this server did since it started, newest first: the requests (who asked, who approved) and the sample notice fixes. */
export const sampleActions = (read: Reader): LedgerEntry[] =>
  [...requestLines(read), ...sampleLog()].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));

/**
 * The lines of a MOCK server: first what was done since it started (who asked, who approved, today's time, from the
 * Operations module), then the 12,000 generated lines, which end yesterday. Same fold as the lab's log.
 */
export function mockSource(
  actions: (read: Reader) => LedgerEntry[] = sampleActions,
  now: () => Date = () => new Date(),
): Source {
  let sample: LedgerEntry[] | undefined;
  let kept = { rev: '', entries: [] as LedgerEntry[] };
  // A short name for the actions as they are now: a selection carries it, and it is capped in length.
  const revOf = (list: LedgerEntry[]): string => {
    let hash = 0x811c9dc5;
    const text = list
      .map((e) => `${e.id}:${e.outcome}:${e.proof ? 1 : 0}:${e.proof?.still?.at ?? ''}`)
      .join('\n');
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return `mock.${list.length}.${hash.toString(16)}`;
  };
  return {
    rev: (read) => revOf(actions(read)),
    entries: (read) => {
      const list = actions(read);
      const current = revOf(list);
      if (kept.rev !== current) {
        sample ??= foldLog(mockText(MOCK_LINES, sampleStart(now())));
        kept = { rev: current, entries: [...list, ...sample] };
      }
      return kept.entries;
    },
  };
}

export interface MockFile {
  format: typeof MOCK_FORMAT;
  version: 1;
  exportedAt: string;
  entries: LedgerEntry[];
}
/** The export of a MOCK server. A line that is not a mock line is never in it. */
export const mockExport = (entries: readonly LedgerEntry[], now = new Date()): MockFile => ({
  format: MOCK_FORMAT,
  version: 1,
  exportedAt: now.toISOString(),
  entries: entries.filter((entry) => entry.mode === 'MOCK'),
});
