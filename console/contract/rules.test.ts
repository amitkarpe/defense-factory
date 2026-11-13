// The rules that read the source (docs/foundation/M1.md, section 2 and test A10).
// Each rule is first shown a file that breaks it, so a rule that finds nothing is not a rule that sees nothing.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import { consoleSource, read } from './source.ts';

const KERNEL = 'console/server/kernel/';
const MODULE = /^console\/server\/modules\/([^/]+)\//;
const ACTIONS = /^console\/server\/modules\/[^/]+\/actions\.ts$/;

/** The paths that a file imports, from the root. A package keeps its own name. */
function imports(file: string, text: string): string[] {
  const found = [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return found.map((name) => (name.startsWith('.') ? posix.join(posix.dirname(file), name) : name));
}

type Rule = (file: string, text: string) => string | false;
const RULES: Record<string, Rule> = {
  // A10: the console starts no program and names no AWS address or package.
  'no AWS call and no child process': (_file, text) =>
    /child_process|@aws-sdk|aws-sdk|amazonaws\.com|\bexecve?\b|\bspawn\b/.test(text) &&
    'names AWS or a child process',

  // The server's one call out is the question to the bridge, in kernel/auth.ts.
  'one call out': (file, text) =>
    file.startsWith('console/server/') &&
    file !== `${KERNEL}auth.ts` &&
    /(?<![.\w])fetch\b(?!\s*:)|['"](node:)?(https?|net|tls|dgram)['"]|undici/.test(text) &&
    'makes a network call outside kernel/auth.ts',

  // Rule 1: a module imports the kernel, the contract, app/src/core, itself, and another module's api.ts.
  'module imports': (file, text) => {
    const own = MODULE.exec(file)?.[1];
    if (!own) return false;
    const allowed = (path: string): boolean =>
      path.startsWith(`console/server/modules/${own}/`) ||
      path.startsWith(KERNEL) ||
      path.startsWith('console/contract/') ||
      path.startsWith('app/src/core/') ||
      /^console\/server\/modules\/[^/]+\/api\.ts$/.test(path);
    const bad = imports(file, text).filter((path) => !allowed(path));
    return bad.length > 0 && `imports ${bad.join(', ')}`;
  },

  // The kernel knows no module: a new module is never a kernel change.
  'kernel imports no module': (file, text) =>
    file.startsWith(KERNEL) &&
    imports(file, text).some((path) => path.startsWith('console/server/modules/')) &&
    'the kernel imports a module',

  // Rule 2: a role is named in kernel/auth.ts and in a module's actions.ts (its rows of the policy table) only.
  'roles in the policy table only': (file, text) =>
    file !== `${KERNEL}auth.ts` &&
    !ACTIONS.test(file) &&
    /['"`](reader|ops|manager)['"`]/.test(text) &&
    'names a role',

  // A module's actions.ts is a table, not code.
  'actions.ts is data': (file, text) =>
    ACTIONS.test(file) &&
    (/=>|\bfunction\b|\bimport\s+(?!type\b)/.test(text) ||
      imports(file, text).some((p) => p !== `${KERNEL}auth.ts`)) &&
    'has code, or imports more than the Policy type',

  // Rule 3: a module never opens a database. From kernel/db.ts it takes types only: the kernel hands it a reader or a transaction.
  'a module opens no database': (file, text) =>
    MODULE.test(file) &&
    /\bimport\s+(?!type\b)[^;]*kernel\/db\.ts|\bimport\s*\([^)]*kernel\/db\.ts/.test(text) &&
    'imports more than types from kernel/db.ts',

  // Rule 3: only the kernel learns who acts. A module reads c.var.actor.
  'who acts is the kernel’s question': (file, text) =>
    file.startsWith('console/server/') &&
    !file.startsWith(KERNEL) &&
    /x-df-person|x-df-session|\.req\.header\(|\.req\.raw\b|\bauthorization\b/i.test(text) &&
    'reads a header that says who acts',
};

const problems = (file: string, text: string): string[] =>
  Object.entries(RULES).flatMap(([name, rule]) => {
    const problem = rule(file, text);
    return problem ? [`${file}: ${problem} (${name})`] : [];
  });

test('each rule sees a file that breaks it', () => {
  const audit = 'console/server/modules/audit/';
  const breaks: [rule: string, file: string, text: string][] = [
    ['no AWS call and no child process', `${audit}read.ts`, `import { execFile } from 'node:child_process';`],
    ['no AWS call and no child process', `${KERNEL}x.ts`, `import { S3Client } from '@aws-sdk/client-s3';`],
    ['no AWS call and no child process', 'console/web/src/x.ts', `const u = 'https://sts.amazonaws.com/';`],
    ['one call out', `${audit}read.ts`, `const r = await fetch(url);`],
    ['one call out', `${KERNEL}http.ts`, `const ask = options.fetch ?? fetch;`],
    ['one call out', 'console/server/index.ts', `import { request } from 'node:https';`],
    ['module imports', `${audit}index.ts`, `import { save } from '../views/store.ts';`],
    ['module imports', `${audit}index.ts`, `import { Hono } from 'hono';`],
    ['module imports', `${audit}index.ts`, `import { DatabaseSync } from 'node:sqlite';`],
    ['module imports', `${audit}index.ts`, `const m = await import('../../../../bridge/ledger.ts');`],
    ['module imports', `${audit}index.ts`, `export { readAll } from '../../../../bridge/ledger.ts';`],
    ['kernel imports no module', `${KERNEL}http.ts`, `import { audit } from '../modules/audit/index.ts';`],
    ['roles in the policy table only', `${audit}index.ts`, `if (c.var.actor.role === 'manager') go();`],
    ['roles in the policy table only', `${KERNEL}http.ts`, 'const r = `ops`;'],
    ['roles in the policy table only', 'console/web/src/modules/audit/List.tsx', `role === "reader"`],
    ['actions.ts is data', `${audit}actions.ts`, `export const A = { 'audit.read': roles.map((r) => r) };`],
    ['actions.ts is data', `${audit}actions.ts`, `import { ROLES } from '../../kernel/auth.ts';`],
    ['a module opens no database', `${audit}index.ts`, `import { openStore } from '../../kernel/db.ts';`],
    [
      'a module opens no database',
      `${audit}index.ts`,
      `import { type Reader, openReadOnly } from '../../kernel/db.ts';`,
    ],
    ['a module opens no database', `${audit}index.ts`, `const db = await import('../../kernel/db.ts');`],
    ['who acts is the kernel’s question', `${audit}index.ts`, `const who = c.req.header('x-df-person');`],
    [
      'who acts is the kernel’s question',
      `${audit}index.ts`,
      `const t = c.req.raw.headers.get('X-DF-Session');`,
    ],
    ['who acts is the kernel’s question', 'console/server/index.ts', `headers['authorization']`],
  ];
  for (const [rule, file, text] of breaks) {
    assert.ok(Object.hasOwn(RULES, rule), rule);
    assert.ok(RULES[rule](file, text), `"${rule}" did not see: ${text}`);
  }
  assert.deepEqual(
    Object.keys(RULES).filter((name) => !breaks.some(([rule]) => rule === name)),
    [],
    'each rule has an example',
  );
});

test('each rule lets the allowed form pass', () => {
  const audit = 'console/server/modules/audit/';
  const fine: [file: string, text: string][] = [
    [`${KERNEL}auth.ts`, `const ask = options.fetch ?? fetch; const r = ['reader', 'ops', 'manager'];`],
    ['console/server/index.ts', `serve({ fetch: app.fetch, hostname: '127.0.0.1' });`],
    [
      `${audit}actions.ts`,
      `import type { Policy } from '../../kernel/auth.ts';\nexport const ACTIONS: Policy = { 'audit.read': ['reader', 'ops'] };`,
    ],
    [
      `${audit}index.ts`,
      `import { ACTIONS } from './actions.ts';\nimport type { ServerModule } from '../../kernel/module.ts';`,
    ],
    [`${audit}index.ts`, `import { filterLog } from '../../../../app/src/core/transfer.ts';`],
    [`${audit}index.ts`, `import type { Reader, Tx } from '../../kernel/db.ts';`],
    [`${audit}index.ts`, `import { saved } from '../views/api.ts';\nconst who = c.var.actor.name;`],
    [`${audit}index.ts`, `import type { Route } from '../../../contract/routes.ts';`],
    ['console/server/modules/index.ts', `import { audit } from './audit/index.ts';`],
  ];
  for (const [file, text] of fine) assert.deepEqual(problems(file, text), [], text);
});

test('the console’s own source breaks no rule', () => {
  const files = consoleSource();
  assert.ok(files.includes('console/server/kernel/http.ts'), 'the source list has the kernel');
  assert.ok(files.includes('console/server/index.ts'));
  assert.deepEqual(
    files.flatMap((file) => problems(file, read(file))),
    [],
  );
});
