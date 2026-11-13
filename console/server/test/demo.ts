// A test module: reads for each row of a small policy table, one change command and one operation command
// with a mock provider. It is not in modules/index.ts, and no real server has it.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { Refusal, type Policy } from '../kernel/auth.ts';
import type { Reader } from '../kernel/db.ts';
import type { ChangeCommand, OperationCommand, Provider, ServerModule } from '../kernel/module.ts';

export const DEMO_ACTIONS: Policy = {
  'demo.read': ['reader', 'ops', 'manager'],
  'demo.work': ['ops', 'manager'],
  'demo.manage': ['manager'],
  'demo.export': ['ops'],
  // The commands, as in the spec's policy table: ops asks, a manager decides.
  'demo.ask': ['ops'],
  'demo.decide': ['manager'],
  'demo.note': ['ops', 'manager'],
};

const DEMO_STEPS = [
  `CREATE TABLE demo_things (id TEXT PRIMARY KEY, value TEXT NOT NULL, rev INTEGER NOT NULL) STRICT;
   INSERT INTO demo_things (id, value, rev) VALUES ('a', 'first', 1), ('b', 'first', 1);`,
];

interface Thing {
  id: string;
  value: string;
}
/** The input check: an id and a value, and nothing else gets through. */
function thing(raw: unknown): Thing {
  const { id, value } = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !/^[a-z]{1,8}$/.test(id)) throw new Refusal(400, 'Name the thing.');
  if (typeof value !== 'string' || !value || value.length > 100) throw new Refusal(400, 'Give a value.');
  return { id, value };
}
const revision = (read: Reader, input: Thing): number =>
  read.get<{ rev: number }>('SELECT rev FROM demo_things WHERE id = ?', input.id)?.rev ?? 0;

/** A change in this database only. The value "throw" breaks it after its write, to show that nothing is stored. */
const note: ChangeCommand<Thing> = {
  kind: 'change',
  action: 'demo.note',
  modes: ['MOCK'],
  input: thing,
  target: (input) => `thing:${input.id}`,
  revision,
  change: (tx, input) => {
    tx.run('UPDATE demo_things SET value = ?, rev = rev + 1 WHERE id = ?', input.value, input.id);
    if (input.value === 'throw') throw new Error('The change broke after its write.');
    return { rev: revision(tx, input) };
  },
};

/** A change through the mock provider, after a manager's approval. */
const ask: OperationCommand<Thing> = {
  kind: 'operation',
  action: 'demo.ask',
  approve: 'demo.decide',
  modes: ['MOCK'],
  input: thing,
  target: (input) => `thing:${input.id}`,
  revision,
  operation: 'demo-set',
  applied: (tx, input) => {
    tx.run('UPDATE demo_things SET value = ?, rev = rev + 1 WHERE id = ?', input.value, input.id);
    if (input.value === 'unstorable') throw new Error('The module broke after its write.');
  },
};

/**
 * The mock provider. Each `apply` is counted, in memory and (for a test that kills the process) in a file.
 * The value steers it: "slow" does not end, "fail" is refused by the provider, "odd" gives a result that
 * cannot be written as JSON ("unstorable" breaks the module's own write after the provider answered),
 * "die-after" ends the process after `apply` has returned and before the caller can go on.
 */
export function mockProvider(callsFile?: string): { provider: Provider; calls: () => string[] } {
  const memory: string[] = [];
  const calls = (): string[] =>
    callsFile
      ? existsSync(callsFile)
        ? readFileSync(callsFile, 'utf8').split('\n').filter(Boolean)
        : []
      : memory;
  const provider: Provider = {
    'demo-set': {
      apply: (raw) => {
        const input = raw as Thing;
        if (callsFile) appendFileSync(callsFile, `${input.id}=${input.value}\n`);
        else memory.push(`${input.id}=${input.value}`);
        if (input.value === 'slow') return new Promise(() => {}); // it never ends
        if (input.value === 'fail') return Promise.reject(new Error('The provider refused it.'));
        // A result that cannot be written as JSON.
        if (input.value === 'odd') return Promise.resolve({ big: 10n });
        if (input.value === 'die-after') {
          // The result is handed over, and the process ends before the caller's next line runs.
          const dying = {
            then(resolve: (value: unknown) => void) {
              resolve({ set: input.value });
              process.kill(process.pid, 'SIGKILL');
            },
          };
          return dying as unknown as Promise<unknown>;
        }
        return Promise.resolve({ set: input.value });
      },
      check: (raw) => {
        const input = raw as Thing;
        const mine = calls().filter((line) => line.startsWith(`${input.id}=`));
        return Promise.resolve({
          applied: mine.length,
          last: mine.at(-1)?.slice(input.id.length + 1) ?? null,
        });
      },
    },
  };
  return { provider, calls };
}

/** The module, and a count of how many times any of its read handlers ran. */
export function demoModule(): { module: ServerModule; ran: () => number } {
  let ran = 0;
  const module: ServerModule = {
    id: 'demo',
    actions: DEMO_ACTIONS,
    migrations: DEMO_STEPS,
    commands: [note, ask],
    routes: (kit) => {
      const answer = (what: string) => () => {
        ran += 1;
        return Response.json({ what });
      };
      kit.get('/v1/demo/read', 'demo.read', answer('read'));
      kit.get('/v1/demo/work', 'demo.work', answer('work'));
      kit.get('/v1/demo/manage', 'demo.manage', answer('manage'));
      kit.query('/v1/demo/export', 'demo.export', answer('export'));
      kit.get('/v1/demo/things', 'demo.read', (c) => {
        ran += 1;
        return c.json({ things: c.var.read.all('SELECT id, value, rev FROM demo_things ORDER BY id') });
      });
    },
  };
  return { module, ran: () => ran };
}
