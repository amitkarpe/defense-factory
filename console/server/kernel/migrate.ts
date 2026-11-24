// Versioned migrations with checksums (docs/foundation/M1.md, section 4.1).
// A step is applied once and recorded. A changed step, or a database that is newer than the code, stops the start.
import { createHash } from 'node:crypto';
import { EVENTS_HASH_SQL, EVENTS_HASHED_FROM_SQL, EVENTS_SQL } from './audit.ts';
import type { Reader, Store } from './db.ts';
import { COMMANDS_SQL, COMMAND_KEYS_SQL } from './journal.ts';

/** The SQL steps of one module, in order. A list is only ever added to. */
export interface Steps {
  module: string;
  steps: readonly string[];
}

export const checksum = (sql: string): string => createHash('sha256').update(sql).digest('hex');

/** The kernel's tables and triggers. A module's step may not name them. */
const KERNEL_NAMES = /\b(?:store|migrations|events|commands)\w*/i;
/** What a step makes, drops or alters. A module may do that only to names that start with its id. */
const NAMED =
  /\b(?:CREATE|DROP|ALTER)\s+(?:UNIQUE\s+|TEMP\s+|TEMPORARY\s+)?(?:TABLE|INDEX|TRIGGER|VIEW)\s+(?:IF\s+(?:NOT\s+)?EXISTS\s+)?["'`[]?(\w+)/gi;

/** What is wrong with a module's own steps, before any is applied. */
export function stepProblems({ module, steps }: Steps): string[] {
  if (module === 'kernel') return [];
  if (KERNEL_NAMES.test(`${module}_`)) return [`"${module}" cannot be the id of a module with tables.`];
  return steps.flatMap((sql, i) => {
    const where = `Step ${i + 1} of the module "${module}"`;
    const names = [...sql.matchAll(NAMED)].map((m) => m[1]);
    const foreign = names.filter((name) => !name.startsWith(`${module}_`));
    return [
      ...(KERNEL_NAMES.test(sql) ? [`${where} names a table of the kernel.`] : []),
      ...foreign.map(
        (name) => `${where} makes or changes "${name}". Its names must start with "${module}_".`,
      ),
    ];
  });
}

interface Applied {
  module: string;
  step: number;
  checksum: string;
}
const applied = (read: Reader): Applied[] =>
  read.get(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations'`)
    ? read.all<Applied>('SELECT module, step, checksum FROM migrations ORDER BY module, step')
    : [];

/** Why this database does not fit this code. An empty list: every recorded step is a step of the code, unchanged. */
export function recordedProblems(read: Reader, wanted: Steps[]): string[] {
  const problems: string[] = [];
  for (const row of applied(read)) {
    const steps = wanted.find((w) => w.module === row.module)?.steps;
    const where = `step ${row.step} of the module "${row.module}"`;
    if (!steps)
      problems.push(
        `The database has ${where}, and this code has no such module. The database is newer than the code.`,
      );
    else if (row.step > steps.length)
      problems.push(
        `The database has ${where}, and this code ends at step ${steps.length}. The database is newer than the code.`,
      );
    else if (checksum(steps[row.step - 1]) !== row.checksum)
      problems.push(
        `The SQL of ${where} was changed after it was applied. A step is never edited: add a new one.`,
      );
  }
  return problems;
}

/** The steps of the code that this database does not have yet. */
export function missingSteps(read: Reader, wanted: Steps[]): { module: string; step: number; sql: string }[] {
  const have = new Set(applied(read).map((row) => `${row.module}/${row.step}`));
  return wanted.flatMap(({ module, steps }) =>
    steps.map((sql, i) => ({ module, step: i + 1, sql })).filter((s) => !have.has(`${s.module}/${s.step}`)),
  );
}

/** Applies what is missing, in one transaction. Returns how many steps it applied. */
export function migrate(
  store: Store,
  wanted: Steps[],
  now: () => string = () => new Date().toISOString(),
): number {
  const modules = wanted.map((w) => w.module);
  if (new Set(modules).size !== modules.length) throw new Error('Two modules have the same id.');
  return store.tx((tx) => {
    tx.exec(
      `CREATE TABLE IF NOT EXISTS migrations (
         module TEXT NOT NULL, step INTEGER NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL,
         PRIMARY KEY (module, step)
       ) STRICT`,
    );
    const problems = [...recordedProblems(tx, wanted), ...wanted.flatMap(stepProblems)];
    if (problems.length) throw new Error(problems.join(' '));
    const todo = missingSteps(tx, wanted);
    for (const { module, step, sql } of todo) {
      tx.exec(sql);
      tx.run(
        'INSERT INTO migrations (module, step, checksum, applied_at) VALUES (?, ?, ?, ?)',
        module,
        step,
        checksum(sql),
        now(),
      );
    }
    return todo.length;
  });
}

/** Every step that this code has: the kernel's own, then each module's. */
export const stepsFor = (modules: { id: string; migrations?: readonly string[] }[]): Steps[] => [
  {
    module: 'kernel',
    steps: [EVENTS_SQL, COMMANDS_SQL, EVENTS_HASH_SQL, EVENTS_HASHED_FROM_SQL, COMMAND_KEYS_SQL],
  },
  ...modules.map((m) => ({ module: m.id, steps: m.migrations ?? [] })),
];
