// Owners of rows (Goal P, #593): a person picks a name from the people list as the owner of one row. It runs nothing on
// any server and approves nothing. In LIVE the bridge checks the name against the people list, writes one line of its log
// (kind "owner-set") and answers with the fact; this console keeps that fact to read it back. MOCK does the same here.
import {
  NOT_ON_LIST,
  ownersIn,
  parseOwner,
  type OwnerFact,
  type OwnerNote,
} from '../../../../app/src/core/owner.ts';
import type { RowOwner } from '../../../contract/owners.ts';
import { namedActions, Refusal, SAMPLE_PEOPLE } from '../../kernel/auth.ts';
import type { OperationCommand, Provider, ServerModule } from '../../kernel/module.ts';
import { logSource } from '../audit/api.ts';
import type { Source } from '../audit/api.ts';

const SQL = `CREATE TABLE owners_items (
  key TEXT PRIMARY KEY, label TEXT NOT NULL, owner TEXT NOT NULL, set_by TEXT NOT NULL, set_at TEXT NOT NULL
) STRICT;`;

interface Stored {
  key: string;
  label: string;
  owner: string;
  set_by: string;
  set_at: string;
}
const shown = (r: Stored): RowOwner => ({
  key: r.key,
  label: r.label,
  owner: r.owner,
  setBy: r.set_by,
  setAt: r.set_at,
});

const DECIDE = 'owners.decide';

const set: OperationCommand<OwnerNote> = {
  kind: 'operation',
  action: 'owners.set',
  approve: DECIDE,
  modes: ['MOCK', 'LIVE'],
  operation: 'owner-set',
  readOnly: true,
  input(raw) {
    const parsed = parseOwner(raw);
    if (!parsed.ok) throw new Refusal(400, parsed.message);
    return parsed.value;
  },
  target: (input) => `owner:${input.key}`,
  // The provider (the bridge, or the sample) made the fact: its day and its person. This is its read copy.
  applied(tx, _input, result) {
    const o = (result as { owner?: OwnerFact } | null)?.owner;
    if (!o?.key) throw new Error('The owner pick has no fact.');
    tx.run(
      `INSERT INTO owners_items (key, label, owner, set_by, set_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET label = excluded.label, owner = excluded.owner,
         set_by = excluded.set_by, set_at = excluded.set_at`,
      o.key,
      o.label,
      o.owner,
      o.who,
      o.at,
    );
  },
};

/** MOCK: the sample bridge. It checks the name against the sample people. Nothing leaves this process. */
export const MOCK_PROVIDER: Provider = {
  'owner-set': {
    apply(input, run) {
      const note = input as OwnerNote;
      if (note.owner && !SAMPLE_PEOPLE.some((p) => p.name === note.owner))
        return Promise.reject(new Refusal(400, NOT_ON_LIST));
      return Promise.resolve({
        ok: true,
        owner: { ...note, who: run.who ?? 'Someone', at: new Date().toISOString() },
      });
    },
  },
};

/** `source`: the log to read. Without it, the same source as the Audit module. */
export function ownersModuleOf(source?: Source): ServerModule {
  return {
    id: 'owners',
    migrations: [SQL],
    actions: namedActions({ read: ['owners.read'], write: ['owners.set', DECIDE] }),
    commands: [set],
    routes(kit) {
      const log = source ?? logSource(kit.mode);
      const mode = kit.mode === 'LIVE' ? 'LAB' : 'MOCK';
      // The rows that have a name now. Reading changes nothing.
      kit.get('/v1/owners/items', 'owners.read', (c) => {
        // Goal S (#606): the log holds every pick, so a console with a new database shows the owners again. The newer
        // of the two wins; a newer line that names nobody takes the name off.
        const now = new Map(
          c.var.read.all<Stored>('SELECT * FROM owners_items').map((r) => [r.key, shown(r)]),
        );
        const lines = log.entries(c.var.read).filter((e) => e.mode === mode);
        for (const o of ownersIn(lines).values()) {
          const kept = now.get(o.key);
          if (!kept || Date.parse(o.at) > Date.parse(kept.setAt))
            now.set(o.key, { key: o.key, label: o.label, owner: o.owner, setBy: o.who, setAt: o.at });
        }
        const data = [...now.values()].filter((o) => o.owner).sort((a, b) => a.key.localeCompare(b.key));
        return c.json({ data, total: data.length });
      });
    },
  };
}
export const ownersModule: ServerModule = ownersModuleOf();
