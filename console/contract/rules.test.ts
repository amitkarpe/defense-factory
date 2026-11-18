// Safety rule (docs/TESTING.md): The AI path writes nothing. Here: a reader module imports only what it may, opens no database and writes no file; a page calls the server only through its one door.
// A browser cannot see an import or a write inside a module. Each rule is first shown a file that breaks it.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import { consoleSource, read } from './source.ts';

const KERNEL = 'console/server/kernel/';
const MODULE = /^console\/server\/modules\/([^/]+)\//;
const NODE_FOR_MODULES = ['node:fs', 'node:os', 'node:path', 'node:url'];
const FS_WRITE =
  /\b(appendFile|writeFile|createWriteStream|rename|rmdir|unlink|truncate|copyFile|mkdir|mkdtemp|symlink|chmod|chown|utimes)(Sync)?(?![\w-])|\b(write|writev|rm|cp|link)(Sync)?\s*\(/;

/** The paths that a file imports, from the root. A package keeps its own name. */
function imports(file: string, text: string): string[] {
  const found = [...text.matchAll(/(?<![\w$.-])(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return found.map((name) => (name.startsWith('.') ? posix.join(posix.dirname(file), name) : name));
}

const RULES: Record<string, (file: string, text: string) => string | false> = {
  // The console starts no program and names no AWS address or package.
  'no AWS call and no child process': (_file, text) =>
    /child_process|@aws-sdk|aws-sdk|amazonaws\.com|\b(execve?|spawn)(?![\w-])/.test(text) &&
    'names AWS or a child process',
  // The server calls out only to the bridge: who acts in kernel/auth.ts, and the read routes in kernel/bridge.ts.
  'one call out': (file, text) =>
    file.startsWith('console/server/') &&
    file !== `${KERNEL}auth.ts` &&
    file !== `${KERNEL}bridge.ts` &&
    /(?<![.\w])fetch\b(?!\s*:)|['"](node:)?(https?|net|tls|dgram)['"]|undici/.test(text) &&
    'makes a network call outside kernel/auth.ts and kernel/bridge.ts',
  // A module imports the kernel, the contract, app/src/core, itself and another module's api.ts; from Node, four parts.
  'module imports': (file, text) => {
    const own = MODULE.exec(file)?.[1];
    if (!own) return false;
    const allowed = (path: string): boolean =>
      NODE_FOR_MODULES.includes(path) ||
      path.startsWith(`console/server/modules/${own}/`) ||
      path.startsWith(KERNEL) ||
      path.startsWith('console/contract/') ||
      path.startsWith('app/src/core/') ||
      /^console\/server\/modules\/[^/]+\/api\.ts$/.test(path) ||
      (own === 'operations' && (path === 'app/src/sampleOps.ts' || path === 'app/src/backend.ts')) ||
      (own === 'notice' && (path === 'bridge/alas.ts' || path === 'bridge/osv.ts'));
    const bad = imports(file, text).filter((path) => !allowed(path));
    return bad.length > 0 && `imports ${bad.join(', ')}`;
  },
  // A module never opens a database. From kernel/db.ts it takes types only: the kernel hands it a reader or a transaction.
  'a module opens no database': (file, text) =>
    MODULE.test(file) &&
    /\bimport\s+(?!type\b)[^;]*kernel\/db\.ts|\bimport\s*\([^)]*kernel\/db\.ts/.test(text) &&
    'imports more than types from kernel/db.ts',
  // The page's one call out is the door to the console server.
  'one door from the page': (file, text) =>
    file.startsWith('console/web/src/') &&
    file !== 'console/web/src/kernel/data/door.ts' &&
    /(?<![.\w])fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(text) &&
    'calls a server outside kernel/data/door.ts',
  // A module reads files at most. What it keeps, it keeps in the database, through a command.
  'a module writes no file': (file, text) =>
    MODULE.test(file) && FS_WRITE.test(text) && 'can write, move or delete a file',
};

const problems = (file: string, text: string): string[] =>
  Object.entries(RULES).flatMap(([name, rule]) => (rule(file, text) ? [`${file}: ${name}`] : []));

test('each rule sees a file that breaks it, and lets a look-alike pass', () => {
  const audit = 'console/server/modules/audit/';
  const breaks: [rule: string, file: string, text: string, alike: string][] = [
    [
      'no AWS call and no child process',
      `${audit}read.ts`,
      `import { execFile } from 'node:child_process';`,
      `const a = 'operations.exec-check';`,
    ],
    [
      'one call out',
      `${audit}read.ts`,
      `const r = await fetch(url);`,
      `const a = 'operations.fetch-check'; const prefetch = 1;`,
    ],
    [
      'module imports',
      `${audit}index.ts`,
      `import { DatabaseSync } from 'node:sqlite';`,
      `const a = 'audit.memory-import';`,
    ],
    [
      'module imports',
      `${audit}index.ts`,
      `const m = await import('../../../../bridge/ledger.ts');`,
      `import type { Reader } from '../../kernel/db.ts';`,
    ],
    [
      'a module opens no database',
      `${audit}index.ts`,
      `import { openStore } from '../../kernel/db.ts';`,
      `import type { Reader } from '../../kernel/db.ts';`,
    ],
    [
      'a module opens no database',
      `${audit}index.ts`,
      `const db = await import('../../kernel/db.ts');`,
      `const a = 'audit.kernel-db';`,
    ],
    [
      'one door from the page',
      'console/web/src/modules/audit/AuditPage.tsx',
      `const r = await fetch('/v1/audit/entries');`,
      `const a = 'audit.prefetch'; const t = fetcher.fetched;`,
    ],
    [
      'one door from the page',
      'console/web/src/modules/audit/AuditPage.tsx',
      `const s = new EventSource('/events');`,
      `const a = 'audit.websocket-note';`,
    ],
    [
      'a module writes no file',
      `${audit}source.ts`,
      `import { appendFileSync } from 'node:fs';`,
      `const a = 'automation.rename-tag'; const t = 'renamed';`,
    ],
  ];
  for (const [rule, file, text, alike] of breaks) {
    assert.ok(RULES[rule](file, text), `"${rule}" did not see: ${text}`);
    assert.equal(RULES[rule](file, alike), false, `"${rule}" read a look-alike as a break: ${alike}`);
  }
});

test('the console’s own source breaks no rule', () => {
  const files = consoleSource();
  assert.ok(files.includes('console/server/kernel/http.ts') && files.includes('console/server/index.ts'));
  assert.deepEqual(
    files.flatMap((file) => problems(file, read(file))),
    [],
  );
});
