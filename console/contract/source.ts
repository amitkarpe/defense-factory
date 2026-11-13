// Reads this repository's source for the contract tests. No packages.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The root of the checkout. */
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');
export const readJson = <T>(path: string): T => JSON.parse(read(path)) as T;

const CODE = /\.(ts|tsx|mjs|js)$/;
const SKIP = new Set(['node_modules', 'dist']);

/** Every code file under a folder, as paths from the root with forward slashes. No folder: an empty list. */
export function codeFiles(folder: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    let names;
    try {
      names = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of names) {
      if (SKIP.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (CODE.test(entry.name)) found.push(relative(ROOT, full).split(sep).join('/'));
    }
  };
  walk(join(ROOT, folder));
  return found.sort();
}

/** The console's own source: no tests or test fixtures, and not the contract folder, which names every route and store. */
export const consoleSource = (): string[] =>
  codeFiles('console').filter(
    (f) =>
      !f.startsWith('console/contract/') &&
      !f.startsWith('console/server/test/') &&
      !/\.test\.[a-z]+$/.test(f),
  );
