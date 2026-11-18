// Safety rule (docs/TESTING.md): The AI path writes nothing. Here: a reader module imports only what it may and writes no file.
// The rules that read the source (docs/foundation/M1.md, section 2 and test A10).
// Each rule is first shown a file that breaks it, so a rule that finds nothing is not a rule that sees nothing.
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import { consoleSource, read } from './source.ts';

const KERNEL = 'console/server/kernel/';
const MODULE = /^console\/server\/modules\/([^/]+)\//;
const ACTIONS = /^console\/server\/modules\/[^/]+\/actions\.ts$/;
const NODE_FOR_MODULES = ['node:fs', 'node:os', 'node:path', 'node:url'];
// The long names are never ordinary words, but may be part of a name ("automation.rename-tag"). The short ones count
// only as a call: "the last write" is prose.
const FS_WRITE =
  /\b(appendFile|writeFile|createWriteStream|rename|rmdir|unlink|truncate|copyFile|mkdir|mkdtemp|symlink|chmod|chown|utimes)(Sync)?(?![\w-])|\b(write|writev|rm|cp|link)(Sync)?\s*\(/;
// The page. A page module is a folder under modules/, or the test module in test/.
const WEB = 'console/web/src/';
const WEB_KERNEL = `${WEB}kernel/`;
const PAGE_MODULE = /^console\/web\/src\/(modules\/[^/]+|test)\//;
/** The grid's logic: the pure files and the hooks. GridView.tsx and ListPage.tsx draw. */
const GRID_LOGIC = /^console\/web\/src\/kernel\/grid\/[A-Za-z]+\.ts$/;
const KIT = /^(radix-ui|@radix-ui\/|lucide-react)/;
const VIRTUAL = '@tanstack/react-virtual';

/** The paths that a file imports, from the root. A package keeps its own name. */
function imports(file: string, text: string): string[] {
  // Not a word inside a name, such as the action "operations.memory-import" (M5 slice 6).
  const found = [...text.matchAll(/(?<![\w$.-])(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  return found.map((name) => (name.startsWith('.') ? posix.join(posix.dirname(file), name) : name));
}

type Rule = (file: string, text: string) => string | false;
const RULES: Record<string, Rule> = {
  // A10: the console starts no program and names no AWS address or package.
  'no AWS call and no child process': (_file, text) =>
    /child_process|@aws-sdk|aws-sdk|amazonaws\.com|\b(execve?|spawn)(?![\w-])/.test(text) &&
    'names AWS or a child process',

  // The server calls out only to the bridge: who acts in kernel/auth.ts, and the two read routes in kernel/bridge.ts (M3).
  'one call out': (file, text) =>
    file.startsWith('console/server/') &&
    file !== `${KERNEL}auth.ts` &&
    file !== `${KERNEL}bridge.ts` &&
    /(?<![.\w])fetch\b(?!\s*:)|['"](node:)?(https?|net|tls|dgram)['"]|undici/.test(text) &&
    'makes a network call outside kernel/auth.ts and kernel/bridge.ts',

  // Rule 1: a module imports the kernel, the contract, app/src/core, itself, and another module's api.ts.
  // From Node it takes four parts that read a file or name a path, and nothing more. node:url turns a sample
  // folder's URL into a real path, so a name with a `#` or a `?` is not read as a URL part (Issue #245).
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
      // M4: the Operations pages in MOCK show the old cards' own sample, not a second copy of it.
      // M5 slice 5: the fix run in MOCK is the old page's own sample backend (M5.md, decision 8: it stays).
      (own === 'operations' && (path === 'app/src/sampleOps.ts' || path === 'app/src/backend.ts')) ||
      // Goal 41: pilot mode reads the two caches of the second sources on this Mac, as the old pilot server did.
      (own === 'notice' && (path === 'bridge/alas.ts' || path === 'bridge/osv.ts'));
    const bad = imports(file, text).filter((path) => !allowed(path));
    return bad.length > 0 && `imports ${bad.join(', ')}`;
  },

  // A module reads files at most. What it keeps, it keeps in the database, through a command.
  'a module writes no file': (file, text) =>
    MODULE.test(file) && FS_WRITE.test(text) && 'can write, move or delete a file',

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
    (/=>|\bfunction\s*[\w$*(]|\bimport\s+(?!type\b)/.test(text) ||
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

  // Rule 4: a page module takes its parts and icons from kernel/ui, and its shape from kernel/module.ts.
  'page module imports': (file, text) => {
    const own = PAGE_MODULE.exec(file)?.[1];
    if (!own) return false;
    const allowed = (path: string): boolean =>
      path === 'react' ||
      path.startsWith(`${WEB}${own}/`) ||
      path === `${WEB_KERNEL}module.ts` ||
      path === `${WEB_KERNEL}ui/index.ts` ||
      path.startsWith('console/contract/') ||
      path.startsWith('app/src/core/') ||
      /^console\/web\/src\/modules\/[^/]+\/api\.ts$/.test(path) ||
      // The module list of the demonstration build is the test module and the real list.
      (file === `${WEB}test/modules.ts` && path === `${WEB}modules/index.ts`);
    const bad = imports(file, text).filter((path) => !allowed(path));
    return bad.length > 0 && `imports ${bad.join(', ')}`;
  },

  // Rule 4: a page module writes no colour, no size and no class of its own. The look is in theme/ and ui/.
  'a page module writes no look': (file, text) =>
    PAGE_MODULE.test(file) &&
    /\bclassName\b|\bstyle\s*[=:]|['"`]#[0-9a-fA-F]{3,8}['"`]|\b(rgba?|hsla?|oklch)\(|\b\d+(\.\d+)?(px|rem|em)\b/.test(
      text,
    ) &&
    'writes a class, a colour or a size of its own',

  // Section 5.3: the grid's logic has no kit code in it, so another kit changes GridView and kernel/ui only.
  'the grid logic has no kit code': (file, text) =>
    GRID_LOGIC.test(file) &&
    imports(file, text).some((p) => KIT.test(p) || p === VIRTUAL || p.startsWith(`${WEB_KERNEL}ui/`)) &&
    'the grid logic imports the kit',

  // Section 5.4: the kit is behind kernel/ui. Only GridView also knows the part that draws many rows.
  'the kit stays behind kernel/ui': (file, text) =>
    file.startsWith(WEB) &&
    !file.startsWith(`${WEB_KERNEL}ui/`) &&
    imports(file, text).some(
      (p) => KIT.test(p) || (p === VIRTUAL && file !== `${WEB_KERNEL}grid/GridView.tsx`),
    ) &&
    'imports the kit outside kernel/ui',

  // The page's one call out is the door to the console server.
  'one door from the page': (file, text) =>
    file.startsWith(WEB) &&
    file !== `${WEB_KERNEL}data/door.ts` &&
    /(?<![.\w])fetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(text) &&
    'calls a server outside kernel/data/door.ts',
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
    ['module imports', `${audit}index.ts`, `import { readFile } from 'node:fs/promises';`],
    ['module imports', `${audit}index.ts`, `import { createServer } from 'node:http';`],
    ['a module writes no file', `${audit}source.ts`, `import { appendFileSync } from 'node:fs';`],
    ['a module writes no file', `${audit}source.ts`, `fs.rmSync(path, { recursive: true });`],
    [
      'a module writes no file',
      'console/server/modules/views/store.ts',
      `mkdirSync(dir); fs.write(fd, text);`,
    ],
    ['module imports', `${audit}index.ts`, `const m = await import('../../../../bridge/ledger.ts');`],
    ['module imports', `${audit}index.ts`, `export { readAll } from '../../../../bridge/ledger.ts';`],
    ['kernel imports no module', `${KERNEL}http.ts`, `import { audit } from '../modules/audit/index.ts';`],
    ['roles in the policy table only', `${audit}index.ts`, `if (c.var.actor.role === 'manager') go();`],
    ['roles in the policy table only', `${KERNEL}http.ts`, 'const r = `ops`;'],
    ['roles in the policy table only', 'console/web/src/modules/audit/List.tsx', `role === "reader"`],
    ['actions.ts is data', `${audit}actions.ts`, `export const A = { 'audit.read': roles.map((r) => r) };`],
    ['actions.ts is data', `${audit}actions.ts`, `import { ROLES } from '../../kernel/auth.ts';`],
    ['actions.ts is data', `${audit}actions.ts`, `export function rows() { return {}; }`],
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
    ['page module imports', `${WEB}modules/audit/index.ts`, `import { Dialog } from 'radix-ui';`],
    [
      'page module imports',
      `${WEB}modules/audit/index.ts`,
      `import { Button } from '../../kernel/ui/button.tsx';`,
    ],
    ['page module imports', `${WEB}modules/audit/index.ts`, `import { saved } from '../views/store.ts';`],
    ['page module imports', `${WEB}test/lines.ts`, `import { MODULES } from '../modules/index.ts';`],
    [
      'page module imports',
      `${WEB}modules/audit/index.ts`,
      `import { createDoor } from '../../kernel/data/door.ts';`,
    ],
    [
      'page module imports',
      `${WEB}test/lines.ts`,
      `import { useVirtualizer } from '@tanstack/react-virtual';`,
    ],
    ['a page module writes no look', `${WEB}modules/audit/List.tsx`, `<p className="text-red-600">x</p>`],
    ['a page module writes no look', `${WEB}modules/audit/List.tsx`, `<p style={{ margin: 0 }}>x</p>`],
    ['a page module writes no look', `${WEB}modules/audit/index.ts`, `const tone = '#b91c1c';`],
    ['a page module writes no look', `${WEB}modules/audit/index.ts`, `const gap = '12px';`],
    ['a page module writes no look', `${WEB}test/lines.ts`, `const c = 'oklch(0.5 0.2 27)';`],
    [
      'the grid logic has no kit code',
      `${WEB_KERNEL}grid/useGridKeys.ts`,
      `import { cx } from '../ui/index.ts';`,
    ],
    [
      'the grid logic has no kit code',
      `${WEB_KERNEL}grid/cache.ts`,
      `import { x } from '@tanstack/react-virtual';`,
    ],
    [
      'the kit stays behind kernel/ui',
      `${WEB_KERNEL}shell/Shell.tsx`,
      `import { Moon } from 'lucide-react';`,
    ],
    [
      'the kit stays behind kernel/ui',
      `${WEB_KERNEL}grid/ListPage.tsx`,
      `import { Dialog } from 'radix-ui';`,
    ],
    [
      'the kit stays behind kernel/ui',
      `${WEB_KERNEL}grid/ListPage.tsx`,
      `import { x } from '@tanstack/react-virtual';`,
    ],
    ['one door from the page', `${WEB_KERNEL}grid/ListPage.tsx`, `const r = await fetch('/v1/meta');`],
    ['one door from the page', `${WEB}modules/audit/index.ts`, `navigator.sendBeacon('/x');`],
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
    [
      `${audit}source.ts`,
      `import { readFileSync, statSync } from 'node:fs';\nimport { join } from 'node:path';`,
    ],
    [`${audit}source.ts`, `// The time of its last write, and a link to the form (see the notes).`],
    [
      `${audit}actions.ts`,
      `import type { Policy } from '../../kernel/auth.ts';\nexport const ACTIONS: Policy = { 'audit.memory-import': ['ops'] };`,
    ],
    [`${audit}index.ts`, `const asked = change('memory-import', (raw) => raw);`],
    [`${audit}index.ts`, `import type { Reader, Tx } from '../../kernel/db.ts';`],
    [`${audit}index.ts`, `import { saved } from '../views/api.ts';\nconst who = c.var.actor.name;`],
    [`${audit}index.ts`, `import type { Route } from '../../../contract/routes.ts';`],
    ['console/server/modules/index.ts', `import { audit } from './audit/index.ts';`],
    [
      `${WEB}modules/audit/index.ts`,
      `import type { ListPage } from '../../kernel/module.ts';\nimport { LogIcon } from '../../kernel/ui/index.ts';\nimport { fields } from './detail.ts';`,
    ],
    [`${WEB}modules/audit/index.ts`, `import { filterLog } from '../../../../../app/src/core/transfer.ts';`],
    [`${WEB}modules/audit/index.ts`, `const text = 'Issue #214, 12 lines, 3 em dashes';`],
    [`${WEB}modules/index.ts`, `import { audit } from './audit/index.ts';`],
    [`${WEB}test/modules.ts`, `import { MODULES as REAL } from '../modules/index.ts';`],
    [`${WEB_KERNEL}data/door.ts`, `const ask = options.ask ?? ((...a) => fetch(...a));`],
    [`${WEB_KERNEL}grid/GridView.tsx`, `import { useVirtualizer } from '@tanstack/react-virtual';`],
    [`${WEB_KERNEL}ui/drawer.tsx`, `import { Dialog } from 'radix-ui';`],
    [`${WEB_KERNEL}grid/useGridQuery.ts`, `import { useSearchParams } from 'react-router';`],
  ];
  for (const [file, text] of fine) assert.deepEqual(problems(file, text), [], text);
});

// A look-alike of each rule's words that must pass: a name, a longer word or prose (the import rule once read the
// action "operations.memory-import" as an import, M5 slice 6). Each rule has one, so a new rule cannot skip it.
test('each rule lets a look-alike of its words pass', () => {
  const audit = 'console/server/modules/audit/';
  const alike: [rule: string, file: string, text: string][] = [
    [
      'no AWS call and no child process',
      `${audit}index.ts`,
      `const a = ['operations.exec-check', 'automation.spawn-fleet']; const t = 'It respawns and executes once.';`,
    ],
    [
      'one call out',
      `${audit}index.ts`,
      `const a = 'operations.fetch-check'; const prefetch = 1; kit.bridge.fetchLog();`,
    ],
    [
      'module imports',
      `${audit}index.ts`,
      `const a = 'audit.memory-import'; const t = 'Imported from the old page.';`,
    ],
    [
      'a module writes no file',
      `${audit}index.ts`,
      `const a = ['automation.rename-tag', 'operations.chmod-check']; const t = 'renamed';`,
    ],
    ['kernel imports no module', `${KERNEL}http.ts`, `// the modules/ folder: import nothing from it`],
    [
      'roles in the policy table only',
      `${audit}index.ts`,
      `const t = ['operations', "managers", \`readers\`];`,
    ],
    [
      'actions.ts is data',
      `${audit}actions.ts`,
      `import type { Policy } from '../../kernel/auth.ts';\nexport const A: Policy = { 'operations.function-check': ['ops'] };`,
    ],
    [
      'a module opens no database',
      `${audit}index.ts`,
      `import type { Reader } from '../../kernel/db.ts'; // import the db.ts types`,
    ],
    [
      'who acts is the kernel’s question',
      `${audit}index.ts`,
      `const t = 'The authorizations page'; const who = c.var.actor;`,
    ],
    [
      'page module imports',
      `${WEB}modules/audit/index.ts`,
      `const a = 'audit.memory-import'; const t = 'Imported from the old page.';`,
    ],
    [
      'a page module writes no look',
      `${WEB}modules/audit/index.ts`,
      `const t = ['classNames', 'styleguide', '12 pixels', 'Issue #214'];`,
    ],
    [
      'the grid logic has no kit code',
      `${WEB_KERNEL}grid/useGridKeys.ts`,
      `// radix-ui and lucide-react stay behind kernel/ui`,
    ],
    [
      'the kit stays behind kernel/ui',
      `${WEB_KERNEL}shell/Shell.tsx`,
      `import { MoonIcon } from '../ui/index.ts'; // lucide-react`,
    ],
    [
      'one door from the page',
      `${WEB}modules/audit/index.ts`,
      `const r = await kit.fetch('/v1/x'); const prefetch = () => 1;`,
    ],
  ];
  for (const [rule, file, text] of alike) {
    assert.ok(Object.hasOwn(RULES, rule), rule);
    assert.equal(RULES[rule](file, text), false, `"${rule}" read a look-alike as a break: ${text}`);
  }
  assert.deepEqual(
    Object.keys(RULES).filter((name) => !alike.some(([rule]) => rule === name)),
    [],
    'each rule has a look-alike',
  );
});

test('the console’s own source breaks no rule', () => {
  const files = consoleSource();
  assert.ok(files.includes('console/server/kernel/http.ts'), 'the source list has the kernel');
  assert.ok(files.includes('console/server/index.ts'));
  assert.ok(files.includes('console/web/src/kernel/grid/GridView.tsx'), 'the source list has the page');
  assert.ok(files.includes('console/web/src/test/lines.ts'), 'and the page half of the test module');
  assert.deepEqual(
    files.flatMap((file) => problems(file, read(file))),
    [],
  );
});
