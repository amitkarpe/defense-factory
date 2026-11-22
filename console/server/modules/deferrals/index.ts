// Deferrals (Goal I, Issue #556): a person records that they will wait on one "Defer for now" row, for a time, with a reason.
// It runs nothing on any server and sends nothing. In LIVE the bridge writes one line of its log (kind "deferred" or
// "deferral-ended") and answers with the fact; this console keeps that fact to read it back. MOCK does the same here.
// The call is made again from the evidence the person saw (callFor, a pure rule): a row whose call is not "Defer for
// now" cannot be deferred. That check stops a mistake; the person who records it is the one who decides.
import {
  ALREADY,
  ENDED_ALREADY,
  NOT_DEFER,
  NO_DEFERRAL,
  deferrable,
  deferralState,
  parseRecord,
  untilOf,
  type DeferralFact,
  type DeferralState,
  type DeferralNote,
} from '../../../../app/src/core/deferral.ts';
import type { Deferral, DeferralEvidence, DeferralRecord } from '../../../contract/deferrals.ts';
import { namedActions, Refusal } from '../../kernel/auth.ts';
import type { Reader } from '../../kernel/db.ts';
import type { OperationCommand, Provider, ServerModule } from '../../kernel/module.ts';

const SQL = `CREATE TABLE deferrals_items (
  id TEXT PRIMARY KEY, key TEXT NOT NULL, label TEXT NOT NULL, reason TEXT NOT NULL,
  until TEXT NOT NULL, recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL,
  ended_at TEXT, ended_by TEXT, end_note TEXT, evidence TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX deferrals_one_standing ON deferrals_items (key) WHERE ended_at IS NULL;
CREATE INDEX deferrals_by_time ON deferrals_items (recorded_at, id);`;

interface Stored {
  id: string;
  key: string;
  label: string;
  reason: string;
  until: string;
  recorded_by: string;
  recorded_at: string;
  ended_at: string | null;
  ended_by: string | null;
  end_note: string | null;
  evidence: string;
}
const shown = (r: Stored): Deferral => ({
  id: r.id,
  key: r.key,
  label: r.label,
  reason: r.reason,
  until: r.until,
  recordedBy: r.recorded_by,
  recordedAt: r.recorded_at,
  endedAt: r.ended_at,
  endedBy: r.ended_by,
  endNote: r.end_note,
  evidence: JSON.parse(r.evidence) as DeferralEvidence,
});
/** A standing row, read now: the day can reopen it here. A change of the evidence is read by the page, which has the row's evidence now. */
const readNow = (r: Stored, now: Date): Deferral & { state: DeferralState } => {
  const d = shown(r);
  return { ...d, state: deferralState(d, now) };
};

const bad = (words: string): never => {
  throw new Refusal(400, words);
};

const standing = (read: Reader, key: string): Stored | undefined =>
  read.get<Stored>('SELECT * FROM deferrals_items WHERE key = ? AND ended_at IS NULL', key);

const DECIDE = 'deferrals.decide';

const record: OperationCommand<DeferralRecord> = {
  kind: 'operation',
  action: 'deferrals.record',
  approve: DECIDE,
  modes: ['MOCK', 'LIVE'],
  operation: 'deferral-record',
  readOnly: true,
  input(raw) {
    const parsed = parseRecord(raw);
    if (!parsed.ok) return bad(parsed.message);
    if (!deferrable(parsed.value.evidence)) throw new Refusal(409, NOT_DEFER);
    return parsed.value;
  },
  target: (input) => `deferral:${input.key}`,
  mayDecide(tx, input) {
    if (standing(tx, input.key)) throw new Refusal(409, ALREADY);
  },
  // The provider (the bridge, or the sample) made the fact: its id, its day and its person. This is its read copy.
  applied(tx, _input, result) {
    const d = (result as { deferral?: DeferralFact } | null)?.deferral;
    if (!d?.id) throw new Error('The deferral has no fact.');
    tx.run(
      `INSERT INTO deferrals_items (id, key, label, reason, until, recorded_by, recorded_at, evidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      d.id,
      d.key,
      d.label,
      d.reason,
      d.until,
      d.who,
      d.at,
      JSON.stringify(d.evidence ?? {}),
    );
  },
};

const end: OperationCommand<{ id: string; note: string }> = {
  kind: 'operation',
  action: 'deferrals.end',
  approve: DECIDE,
  modes: ['MOCK', 'LIVE'],
  operation: 'deferral-end',
  readOnly: true,
  input(raw) {
    const f = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const id = typeof f.id === 'string' ? f.id.trim() : '';
    if (!/^[a-f0-9]{32}$/.test(id)) return bad('Name the deferral.');
    const note =
      f.note === undefined ? 'Ended by a person.' : typeof f.note === 'string' ? f.note.trim() : '';
    if (!note || note.length > 200 || /[\u0000-\u001f]/.test(note))
      return bad('The note is up to 200 characters.');
    return { id, note };
  },
  target: ({ id }) => `deferral:${id}`,
  mayDecide(tx, { id }) {
    const row = tx.get<Stored>('SELECT * FROM deferrals_items WHERE id = ?', id);
    if (!row) throw new Refusal(404, NO_DEFERRAL);
    if (row.ended_at) throw new Refusal(409, ENDED_ALREADY);
  },
  applied(tx, _input, result) {
    const d = (result as { deferral?: DeferralFact } | null)?.deferral;
    if (!d?.id) throw new Error('The deferral has no fact.');
    tx.run(
      'UPDATE deferrals_items SET ended_at = ?, ended_by = ?, end_note = ? WHERE id = ? AND ended_at IS NULL',
      d.at,
      d.who,
      d.endNote ?? 'Ended by a person.',
      d.id,
    );
  },
};

/** MOCK: the sample bridge. It makes the same fact the bridge makes. Nothing leaves this process. */
export const MOCK_PROVIDER: Provider = {
  'deferral-record': {
    apply(input, run) {
      const r = input as DeferralRecord;
      const at = new Date();
      const deferral: DeferralNote = {
        id: crypto.randomUUID().replaceAll('-', ''),
        key: r.key,
        label: r.label,
        reason: r.reason,
        until: untilOf(at, r.days),
        evidence: r.evidence,
      };
      return Promise.resolve({
        ok: true,
        deferral: { ...deferral, who: run.who ?? 'Someone', at: at.toISOString() },
      });
    },
  },
  'deferral-end': {
    apply(input, run) {
      const i = input as { id: string; note: string };
      return Promise.resolve({
        ok: true,
        deferral: { id: i.id, endNote: i.note, who: run.who ?? 'Someone', at: new Date().toISOString() },
      });
    },
  },
};

export const deferralsModule: ServerModule = {
  id: 'deferrals',
  migrations: [SQL],
  actions: namedActions({ read: ['deferrals.read'], write: ['deferrals.record', 'deferrals.end', DECIDE] }),
  commands: [record, end],
  routes(kit) {
    // The standing deferrals and the 50 most recent that ended. Reading changes nothing.
    kit.get('/v1/deferrals/items', 'deferrals.read', (c) => {
      const now = new Date();
      const open = c.var.read
        .all<Stored>('SELECT * FROM deferrals_items WHERE ended_at IS NULL ORDER BY until, id')
        .map((r) => readNow(r, now));
      const ended = c.var.read
        .all<Stored>(
          'SELECT * FROM deferrals_items WHERE ended_at IS NOT NULL ORDER BY ended_at DESC, id LIMIT 50',
        )
        .map(shown);
      return c.json({ data: open, ended, total: open.length });
    });
  },
};
