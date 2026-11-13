// A database in a temporary folder, for one test file. The folder is removed when the file's tests end.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { openStore, type Store } from '../kernel/db.ts';
import { migrate, stepsFor } from '../kernel/migrate.ts';
import type { Mode } from '../kernel/mode.ts';

const folders: string[] = [];
const stores: Store[] = [];
after(() => {
  for (const store of stores) store.close();
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

/** A new empty folder outside the checkout. */
export function tempFolder(): string {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'df-console-')));
  folders.push(folder);
  return folder;
}

/** A new database with the kernel's steps and the steps of these modules. */
export function tempStore(
  mode: Mode = 'MOCK',
  modules: { id: string; migrations?: readonly string[] }[] = [],
): Store {
  const store = openStore({ dir: join(tempFolder(), 'data'), mode });
  stores.push(store);
  migrate(store, stepsFor(modules));
  return store;
}
