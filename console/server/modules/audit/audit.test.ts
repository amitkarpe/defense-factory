// The Audit module (docs/foundation/M1.md, section 5.1). Parity with the old page's log: P1, P2, P4, P5, P6.
// (P3, a real bridge beside a real console server, is in the sign-in lane of ./ci.sh.) Then the authority
// tests again, on the module's own routes. The old side here is the bridge's own `readStrict`, not a copy.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { filterLog, makeExport, namesOn, readImport, searchLog } from '../../../../app/src/core/transfer.ts';
import { joinValues } from '../../../contract/values.ts';
import { can, READER, ROLES, type Role } from '../../kernel/auth.ts';
import type { Facets, Page } from '../../kernel/list.ts';
import { error, fakeBridge, HOST, ORIGIN, PAGE, person, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { MODULES } from '../index.ts';
import { auditModule, forViewer, HIDDEN_NOTE } from './index.ts';
import { MOCK_FORMAT, MOCK_LINES, mockExport, mockText } from './mock.ts';
import { logFile } from './source.ts';

// The bridge reads the path of its log once, when it is loaded. So the path is set first.
const FILE = join(tempFolder(), 'ledger.jsonl');
process.env.DF_LEDGER_FILE = FILE;
const bridge = (await import(new URL('../../../../bridge/ledger.ts', import.meta.url).href)) as {
  LEDGER_FILE: string;
  readStrict(): LedgerEntry[];
  readAll(): LedgerEntry[];
};
assert.equal(bridge.LEDGER_FILE, FILE);

const ENV = { DF_LEDGER_FILE: FILE };
/** No test here may reach a real bridge: every LIVE server gets a stand-in, and most tests count its calls. */
const noBridge = () => fakeBridge(() => Promise.reject(new Error('no bridge in this test')));
const live = (ask = noBridge().ask) => server('LIVE', ask, undefined, [auditModule(ENV)]);
const mock = () => server('MOCK', undefined, undefined, [auditModule(ENV)]);
type Lab = ReturnType<typeof live>;

const LIST = '/v1/audit/entries';
const put = (text: string): void => writeFileSync(FILE, text);
const gone = (): void => rmSync(FILE, { force: true });
const entryLine = (entry: LedgerEntry): string => JSON.stringify({ type: 'entry', entry });
const patchLine = (id: string, patch: Partial<LedgerEntry>): string =>
  JSON.stringify({ type: 'patch', id, patch });
const minute = (n: number): string => new Date(Date.UTC(2026, 2, 1) + n * 60_000).toISOString();
const entry = (n: number, more: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: `id-${n}`,
  at: minute(n),
  kind: 'drop',
  mode: 'LAB',
  who: 'Asha Rao',
  what: `advisory-${n}.csv`,
  outcome: 'Read.',
  ...more,
});

async function ask<T>(s: Lab, path: string): Promise<T> {
  const r = await s.call(path);
  assert.equal(r.status, 200, path);
  return (await r.json()) as T;
}
/** Every page of the list, joined. `query` starts with "&". */
async function everything(s: Lab, query = ''): Promise<{ lines: LedgerEntry[]; total: number; rev: string }> {
  const lines: LedgerEntry[] = [];
  for (let offset = 0; ; offset += 200) {
    const page = await ask<Page<LedgerEntry>>(s, `${LIST}?offset=${offset}&limit=200${query}`);
    lines.push(...page.data);
    if (page.data.length < 200) return { lines, total: page.total, rev: page.rev };
  }
}
const exported = (s: Lab, selection: unknown) =>
  s.call(`${LIST}/export`, PAGE, post(JSON.stringify({ selection })));

// ---------- fixtures ----------

const SAME = minute(500);
const TRICKY = [
  entryLine(entry(1)),
  '{"type":"entry","entry":{"id":"cut-off","at":"2026-03-01T00:0', // a line that was cut off
  'this is not JSON',
  '',
  entryLine(entry(2)),
  patchLine('id-2', { outcome: 'Fixed.', ended: minute(3) }),
  patchLine('id-2', { outcome: 'Fixed, and the scanner agrees.', ended: minute(9) }), // the first `ended` stays
  patchLine('id-404', { outcome: 'A change for a line that is not there.' }),
  entryLine(entry(3, { what: 'the first one with this id' })),
  entryLine(entry(4)),
  entryLine(entry(3, { what: 'the second one with this id', at: minute(40) })), // the same id twice
  entryLine({ ...entry(0), id: 'z-line', at: SAME }),
  entryLine({ ...entry(0), id: 'a-line', at: SAME }), // the same time: z was written first, and stays first
  '   ',
].join('\n');

const KINDS = ['drop', 'approved', 'patched', 'rule-fix', 'declined', 'demoted'] as const;
const WRITERS = ['Asha Rao', 'Ben Tan', 'Mei Lin', 'Dev Kumar', 'Defense Factory, by itself'];
const PACKAGES = ['openssl', 'curl', 'glibc', 'sudo'];
/** 400 lab lines with what a person searches for: packages, servers, CVE numbers, files, and approvers. */
function rich(): LedgerEntry[] {
  return Array.from({ length: 400 }, (_, i) => {
    const n = i + 1;
    const kind = KINDS[n % KINDS.length];
    const pkg = PACKAGES[n % PACKAGES.length];
    const proof = {
      plan: { digest: `d${n}`, createdAt: minute(n), files: [`advisory-${n % 9}.csv`], targets: [] },
      finishedAt: minute(n + 1),
      openItems: [],
      approver: WRITERS[(n + 1) % 4],
      // Only an approver, never a writer: the filter must find the line by this name too.
      ...(n % 7 === 0 ? { secondApprover: 'Sam Approver' } : {}),
      results: [
        {
          server: `srv-${String(n % 12).padStart(2, '0')}`,
          pkg,
          fixedVersion: '1.2.3',
          status: n % 5 ? 'fixed' : 'not-fixed',
          note: '',
          checks: 1,
          cves: [`CVE-2026-${String(n % 30).padStart(4, '0')}`],
        },
      ],
    };
    return entry(n, {
      // Every sixth line has the time of the line before it.
      at: minute(n - (n % 6 === 0 ? 1 : 0)),
      kind,
      who: WRITERS[n % WRITERS.length],
      what: kind === 'drop' ? `advisory-${n % 9}.csv` : `${pkg} on srv-${String(n % 12).padStart(2, '0')}`,
      outcome: kind === 'declined' ? 'Nothing ran.' : `Done for ${pkg}.`,
      ...(kind === 'approved' ? { proof: proof as unknown as LedgerEntry['proof'], approval: 'HUMAN' } : {}),
    });
  });
}
const text = (entries: LedgerEntry[]): string => entries.map(entryLine).join('\n') + '\n';

// ---------- P1 ----------

test('P1: the new default list is the old fold, line for line, on every kind of log', async () => {
  const logs: [name: string, write: () => void, count: number][] = [
    ['a log that is not there yet', gone, 0],
    ['an empty log', () => put(''), 0],
    ['a small log', () => put(text([entry(1), entry(2), entry(3)])), 3],
    ['12,000 lines', () => put(mockText().replaceAll('"mode":"MOCK"', '"mode":"LAB"')), 12_000],
    ['damaged lines, changes, one id twice, one time twice', () => put(TRICKY), 6],
  ];
  let last = { rev: '', ids: '' };
  let s = live();
  for (const [name, write, count] of logs) {
    write();
    // A log with a damaged line removes nothing from the copy (that line may be a row's last good copy). So the
    // damaged log is the first log of a new console here, and the other logs replace each other on one console.
    if (name.startsWith('damaged')) s = live();
    const old = bridge.readStrict();
    assert.equal(old.length, count, name);
    const now = await everything(s);
    assert.equal(now.total, old.length, `${name}: the same count`);
    assert.deepEqual(
      now.lines.map((l) => l.id),
      old.map((l) => l.id),
      `${name}: the same ids in the same order`,
    );
    assert.deepEqual(now.lines, old, `${name}: the same fields`);
    // Other lines are another revision. A log that is not there and an empty log have the same lines: none.
    const ids = JSON.stringify(now.lines);
    if (ids !== last.ids && !name.startsWith('damaged'))
      assert.notEqual(now.rev, last.rev, `${name}: another log is another revision`);
    last = { rev: now.rev, ids };

    // Oldest first: the times the other way round, and lines with the same time still in the order of the file.
    const oldestFirst = [...old].sort((a, b) => a.at.localeCompare(b.at));
    assert.deepEqual((await everything(s, '&sort=at&order=asc')).lines, oldestFirst, `${name}: oldest first`);
  }

  // The last log is the hard one. What the fold must have done with it, said once more in plain words.
  const { lines } = await everything(s);
  const ids = lines.map((l) => l.id);
  assert.deepEqual(ids, ['z-line', 'a-line', 'id-3', 'id-4', 'id-2', 'id-1']);
  const second = lines.find((l) => l.id === 'id-2')!;
  assert.deepEqual([second.outcome, second.ended], ['Fixed, and the scanner agrees.', minute(3)]);
  assert.equal(lines.find((l) => l.id === 'id-3')!.what, 'the second one with this id');
  assert.ok(lines.every((l) => l.mode === 'LAB'));
});

// ---------- P2 ----------

test('P2: 20 seeded pairs of filter and search give what the old two functions give, in the same order', async () => {
  put(text(rich()));
  const old = bridge.readStrict();
  const s = live();
  const kinds = ['', ...KINDS];
  const people = ['', ...WRITERS, 'Sam Approver', 'Nobody Here'];
  const questions = [
    '',
    'openssl',
    'what did we do about curl?',
    'srv-07',
    'CVE-2026-0007',
    '2026-03-01',
    '1 Mar 2026',
    'glibc not-fixed',
    'advisory-4.csv',
    'nothing-like-this',
  ];
  let seed = 4_214;
  const next = (n: number): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const pairs = Array.from({ length: 20 }, () => ({
    kind: kinds[next(kinds.length)],
    who: people[next(people.length)],
    q: questions[next(questions.length)],
  }));
  // Two pairs are named, so the seed cannot leave them out: a name with a comma, and a name that only approved.
  pairs[0] = { kind: 'demoted', who: 'Defense Factory, by itself', q: '' };
  pairs[1] = { kind: '', who: 'Sam Approver', q: 'openssl' };

  let found = 0;
  for (const { kind, who, q } of pairs) {
    // These reads are a signed-out reader's: a failed fix's notes come back hidden (G41 M2.1), the rest as the old page.
    const expected = filterLog(searchLog(old, q), kind, who).map((e) => forViewer(e, READER));
    const query =
      (q ? `&q=${encodeURIComponent(q)}` : '') +
      (kind ? `&kind=${encodeURIComponent(joinValues([kind]))}` : '') +
      (who ? `&who=${encodeURIComponent(joinValues([who]))}` : '');
    const now = await everything(s, query);
    const what = JSON.stringify({ kind, who, q });
    assert.equal(now.total, expected.length, what);
    assert.deepEqual(now.lines, expected, what);
    if (expected.length) found += 1;
  }
  assert.ok(found >= 10, `${found} of 20 pairs found something`);
  assert.ok(filterLog(old, 'demoted', 'Defense Factory, by itself').length > 0);
  const approvedOnly = filterLog(old, '', 'Sam Approver');
  assert.ok(approvedOnly.length > 0 && approvedOnly.every((l) => l.who !== 'Sam Approver'));

  // The values that the filter menus offer are the old page's: every kind, and every name on a line.
  const facets = await ask<Facets>(s, `${LIST}/facets`);
  assert.deepEqual(
    facets.facets.kind.map((f) => [f.value, f.count]),
    [...new Set(old.map((l) => l.kind))].sort().map((k) => [k, old.filter((l) => l.kind === k).length]),
  );
  assert.deepEqual(
    facets.facets.who.map((f) => [f.value, f.count]),
    [...new Set(old.flatMap(namesOn))]
      .sort()
      .map((name) => [name, old.filter((l) => namesOn(l).includes(name)).length]),
  );
});

// ---------- P4 ----------

test('P4: a log that is there and cannot be read is never an empty list: the last lines stay, with their time', async () => {
  const s = live();
  put(text([entry(1), entry(2)]));
  assert.equal((await everything(s)).total, 2);
  const at = async () => ((await (await s.call('/v1/meta')).json()) as { followedAt: string }).followedAt;
  const before = await at();
  assert.ok(before, 'LIVE: the time of the last follow');

  const cases: [name: string, breakIt: () => void, mend: () => void][] = [
    ['no permission to read', () => chmodSync(FILE, 0o000), () => chmodSync(FILE, 0o600)],
    [
      'a folder in its place',
      () => (gone(), mkdirSync(FILE)),
      () => (rmSync(FILE, { recursive: true }), put(text([entry(1), entry(2), entry(3)]))),
    ],
  ];
  for (const [name, breakIt, mend] of cases) {
    const kept = (await everything(s)).total;
    const was = await at();
    breakIt();
    try {
      assert.throws(() => bridge.readStrict(), `${name}: the old strict read throws`);
      assert.deepEqual(bridge.readAll(), [], `${name}: the old route shows an empty list (the difference)`);
      // The new list keeps the lines of the last import, and the time on the page does not move on.
      assert.equal((await everything(s)).total, kept, name);
      assert.equal(await at(), was, `${name}: the time stays at the last good follow`);
      // A MOCK server with the same setting never looks at that path.
      assert.equal((await ask<Page<LedgerEntry>>(mock(), LIST)).total, MOCK_LINES, name);
    } finally {
      mend();
    }
    await new Promise((r) => setTimeout(r, 5));
    assert.notEqual(await at(), was, `${name}: the time moves again when the log can be read`);
  }
  assert.equal((await everything(s)).total, 3, 'the new line is there');
});

test('the copy keeps its rows: a log that goes away, and a damaged last line', async () => {
  const s = live();
  put(text([entry(1), entry(2), entry(3)]));
  assert.equal((await everything(s)).total, 3);
  const at = async () => ((await (await s.call('/v1/meta')).json()) as { followedAt: string }).followedAt;
  const was = await at();
  // The log is moved away: a failed read, not an empty log. The rows stay, and the time stops.
  gone();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await everything(s)).total, 3, 'a missing log keeps the rows');
  assert.equal(await at(), was, 'the time stays at the last good follow');
  // The log is back, with its last line cut off half-way: that line keeps its row.
  const lines = text([entry(1), entry(2), entry(3)])
    .trimEnd()
    .split('\n');
  put([...lines.slice(0, 2), lines[2].slice(0, 30)].join('\n'));
  assert.deepEqual(
    (await everything(s)).lines.map((l) => l.id),
    ['id-3', 'id-2', 'id-1'],
    'a damaged line keeps its row',
  );
  assert.notEqual(await at(), was, 'the log could be read again');
});

// ---------- P5 ----------

test('P5: a LIVE export is the old export: all lines, a selection, and a filter without two lines', async () => {
  put(text(rich()));
  const old = bridge.readStrict();
  // A signed-in person gets the old export whole; a signed-out reader's export hides proof text (G41 M2.1, below).
  const s = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  const { rev } = await everything(s);
  const same = async (selection: unknown, lines: LedgerEntry[], what: string) => {
    const r = await s.call(
      `${LIST}/export`,
      { ...PAGE, 'x-df-session': 'token-1' },
      post(JSON.stringify({ selection })),
    );
    assert.equal(r.status, 200, what);
    const file = (await r.json()) as ReturnType<typeof makeExport>;
    assert.ok(!Number.isNaN(Date.parse(file.exportedAt)), what);
    assert.deepEqual({ ...file, exportedAt: '' }, { ...makeExport(lines), exportedAt: '' }, what);
    // The old import takes the file, line for line.
    const read = readImport(file, new Set());
    assert.deepEqual(
      [read.problem, read.refused, read.skipped, read.add.length],
      ['', 0, 0, lines.length],
      `${what}: the old import accepts it`,
    );
    assert.deepEqual(
      read.add.map((l) => l.id),
      lines.map((l) => l.id),
    );
  };
  await same({ all: true, query: {}, except: [], rev }, old, 'everything');
  const picked = [old[3], old[150], old[151], old[399]];
  await same({ ids: [old[399].id, old[3].id, old[151].id, old[150].id] }, picked, 'four lines by id');
  const approved = filterLog(old, 'approved', '');
  await same(
    { all: true, query: { kind: 'approved' }, except: [approved[0].id, approved[5].id], rev },
    approved.filter((_, i) => i !== 0 && i !== 5),
    'a filter, without two lines',
  );

  // The log grows: the selection of "everything" was made on another list, and is refused.
  put(text([...rich(), entry(900)]));
  const stale = await exported(s, { all: true, query: {}, except: [], rev });
  assert.equal(stale.status, 409);
  assert.equal(await error(stale), 'The list changed since you selected. Look again, then select.');
});

// ---------- P6 ----------

test('P6: mock lines stay mock: the list, the export, and what the old import does with the file', async () => {
  // The lab's log is there, with lab lines. A MOCK server never shows one of them.
  put(text(rich()));
  const s = mock();
  const { lines, total } = await everything(s);
  assert.equal(total, MOCK_LINES);
  assert.equal(lines.length, MOCK_LINES);
  assert.ok(lines.every((l) => l.mode === 'MOCK'));
  assert.equal(new Set(lines.map((l) => l.id)).size, MOCK_LINES);

  const r = await exported(s, { ids: lines.slice(10, 15).map((l) => l.id) });
  assert.equal(r.status, 200);
  const file = (await r.json()) as { format: string; version: number; entries: LedgerEntry[] };
  assert.equal(file.format, MOCK_FORMAT);
  assert.notEqual(file.format, makeExport([]).format);
  assert.deepEqual(file.entries, lines.slice(10, 15));
  assert.ok(file.entries.every((l) => l.mode === 'MOCK'));
  // A lab line that reached the mock export by a fault would be left out.
  assert.deepEqual(mockExport([lines[0], rich()[0]]).entries, [lines[0]]);
  assert.deepEqual(readImport(file, new Set()), {
    add: [],
    skipped: 0,
    refused: 0,
    problem: 'This is not a Defense Factory memory file.',
  });
  // Someone writes the real format name into the file by hand. Every line is still refused: it says MOCK.
  const forged = readImport({ ...file, format: makeExport([]).format }, new Set());
  assert.deepEqual([forged.add.length, forged.refused], [0, 5]);
});

test('LIVE: AWS’s record of a line comes from the bridge, for a signed-in person, by a checked id', async () => {
  const trail = {
    state: 'none',
    writes: [],
    reads: 0,
    note: 'No record.',
    readAt: '2026-11-14T00:00:00.000Z',
  };
  const fb = fakeBridge(() =>
    fb.calls.at(-1)!.url.endsWith('/api/signin/me') ? person('Ben Tan', 'ops')() : Response.json(trail),
  );
  const s = live(fb.ask);
  const id = '2026-11-14T01:00:00.000Z-ab12cd';
  assert.equal((await s.call(`${LIST}/${id}/trail`)).status, 403, 'a signed-out reader');
  const r = await s.call(`${LIST}/${id}/trail`, { 'x-df-session': 'ben-token' });
  assert.deepEqual(await r.json(), trail);
  assert.equal(fb.calls.at(-1)!.url, `http://127.0.0.1:4401/api/trail?entry=${encodeURIComponent(id)}`);
  assert.equal(
    (await s.call(`${LIST}/${encodeURIComponent('a b')}/trail`, { 'x-df-session': 'ben-token' })).status,
    400,
  );
});

// ---------- the authority tests again, on the module's routes ----------

test('A1, A12: Audit declares no command, so no Audit route changes anything', async () => {
  assert.deepEqual(
    MODULES.filter((m) => m.id === 'audit').flatMap((m) => m.commands ?? []),
    [],
  );
  const s = live();
  const mine = s.routes.filter((r) => r.module === 'audit');
  assert.deepEqual(mine.map((r) => `${r.method} ${r.path}`).sort(), [
    `GET ${LIST}`,
    `GET ${LIST}/:id/trail`,
    `GET ${LIST}/facets`,
    `POST ${LIST}/export`,
  ]);
  assert.ok(mine.every((r) => !r.changes));
  assert.equal((await s.call('/v1/audit/commands/import', PAGE, post('{}'))).status, 404);
});

test('A2, A3, A4: in LIVE the Audit routes ask the bridge who a session is, and never trust the page', async () => {
  put(text([entry(1)]));
  const paths = [LIST, `${LIST}/facets`];
  // No token: the reader, as in the old page. A picked name changes nothing, and the bridge is not asked.
  const quiet = noBridge();
  const open = live(quiet.ask);
  for (const path of paths) assert.equal((await open.call(path, { 'x-df-person': 'Mei Lin' })).status, 200);
  assert.equal(quiet.calls.length, 0);
  // A token that the bridge does not know: 401. A bridge that is down: 503. Never the list.
  const unknown = live(fakeBridge(() => Response.json({ error: 'Not signed in.' }, { status: 401 })).ask);
  const down = live(noBridge().ask);
  for (const path of paths) {
    assert.equal((await unknown.call(path, { 'x-df-session': 'old-token' })).status, 401, path);
    assert.equal((await down.call(path, { 'x-df-session': 'token-1' })).status, 503, path);
  }
  const body = post(JSON.stringify({ selection: { ids: ['id-1'] } }));
  assert.equal(
    (await unknown.call(`${LIST}/export`, { ...PAGE, 'x-df-session': 'old-token' }, body)).status,
    401,
  );
  // A known session reads as that person.
  const known = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  assert.equal((await known.call(LIST, { 'x-df-session': 'token-1' })).status, 200);
});

test('A5: a MOCK server asks no bridge and reads no live path, whatever the request says', async () => {
  const outside = fakeBridge(person('Mei Tan', 'manager'));
  const s = server('MOCK', outside.ask, undefined, [
    // A path that would stop a LIVE server at the first read.
    auditModule({ DF_LEDGER_FILE: join(tempFolder(), 'no-such-folder', 'ledger.jsonl', 'x') }),
  ]);
  const headers = { 'x-df-session': 'token-1', 'x-df-person': 'Ben Tan' };
  for (const path of [LIST, `${LIST}?mode=MOCK`, `${LIST}/facets`]) {
    const r = await s.call(path, headers);
    assert.equal(r.status, 200, path);
  }
  assert.equal((await s.call(`${LIST}?mode=LIVE`, headers)).status, 400);
  assert.equal(outside.calls.length, 0);
});

test('A7: each Audit route with each role, through plain HTTP, by the policy table', async () => {
  const as: Record<Role, Record<string, string>> = {
    reader: {},
    ops: { 'x-df-person': 'Ben Tan' },
    manager: { 'x-df-person': 'Mei Lin' },
  };
  const body = post(JSON.stringify({ selection: { ids: ['nothing'] } }));
  // The module's own table: the old page shows and exports the log for everyone on this Mac.
  // A second table, for the test only, shows that the kernel refuses in front of the module's handlers.
  const tables = [
    undefined,
    { 'audit.read': ['manager'], 'audit.export': ['ops', 'manager'], 'audit.trail': ['manager'] },
  ] as const;
  for (const actions of tables) {
    const module = auditModule(ENV);
    const s = server('MOCK', undefined, undefined, [
      actions ? { ...module, actions: { ...actions } } : module,
    ]);
    let refused = 0;
    for (const route of s.routes.filter((r) => r.module === 'audit')) {
      for (const role of ROLES) {
        const may = can(s.policy, role, route.action!);
        const r =
          route.method === 'POST'
            ? await s.call(route.path, { ...as[role], ...PAGE }, body)
            : await s.call(route.path, as[role]);
        // An allowed export of a line that is not there gets past the role check, to the list's own answer (409).
        // AWS's record of a sample line: MOCK says that sample lines ran nowhere (409).
        const yes = route.method === 'POST' || route.path.endsWith('/trail') ? 409 : 200;
        assert.equal(r.status, may ? yes : 403, `${role} ${route.method} ${route.path}`);
        if (!may) refused += 1;
      }
    }
    assert.equal(refused, actions ? 7 : 1);
  }
});

test('A8, A11: the guards stand in front of the Audit routes', async () => {
  const s = mock();
  const body = JSON.stringify({ selection: { ids: ['nothing'] } });
  const refusals: [what: string, r: Response, status: number][] = [
    ['another Host', await s.call(LIST, { host: 'evil.example' }), 403],
    ['another Origin', await s.call(LIST, { origin: 'http://127.0.0.1:4400' }), 403],
    ['this page', await s.call(LIST, { origin: ORIGIN, host: HOST }), 200],
    [
      'a POST without the page header',
      await s.call(`${LIST}/export`, { 'content-type': 'application/json' }, post(body)),
      403,
    ],
    [
      'a form POST',
      await s.call(
        `${LIST}/export`,
        { ...PAGE, 'content-type': 'application/x-www-form-urlencoded' },
        post('a=1'),
      ),
      415,
    ],
    ['a PUT', await s.call(LIST, PAGE, { method: 'PUT', body }), 405],
    ['a DELETE', await s.call(LIST, {}, { method: 'DELETE' }), 405],
    ['the other mode', await s.call(`${LIST}?mode=LIVE`), 400],
    ['an unknown mode', await s.call(`${LIST}?mode=PROD`), 400],
    ['an unknown filter', await s.call(`${LIST}?server=srv-01`), 400],
  ];
  for (const [what, r, status] of refusals) assert.equal(r.status, status, what);
});

test('A9: a read of the log changes nothing: not the database, and not one byte of the log', async () => {
  put(text(rich()));
  const before = { bytes: readFileSync(FILE), stat: statSync(FILE) };
  for (const s of [live(), mock()]) {
    const { rev, lines } = await everything(s);
    const changes = s.store.changes();
    await ask(s, `${LIST}?q=openssl&kind=approved&sort=who`);
    await ask(s, `${LIST}/facets?kind=drop`);
    assert.equal((await exported(s, { all: true, query: {}, except: [], rev })).status, 200);
    assert.equal((await exported(s, { ids: [lines[0].id] })).status, 200);
    assert.equal(s.store.changes(), changes, 'the database');
  }
  const after = { bytes: readFileSync(FILE), stat: statSync(FILE) };
  assert.ok(after.bytes.equals(before.bytes));
  assert.deepEqual(
    [after.stat.size, after.stat.mtimeMs, after.stat.ino, after.stat.mode],
    [before.stat.size, before.stat.mtimeMs, before.stat.ino, before.stat.mode],
  );
});

// ---------- where the log is ----------

test('the log is where the bridge keeps it: the set path, the owner’s folder, or the folder of another lab', () => {
  const home = process.env.HOME!;
  assert.equal(logFile({ DF_LEDGER_FILE: '/somewhere/else.jsonl' }), '/somewhere/else.jsonl');
  assert.equal(logFile({}), join(home, '.local/share/defense-factory/ledger.jsonl'));
  assert.equal(logFile({ DF_LAB_NAME: 'worker1' }), join(home, '.local/share/defense-factory/ledger.jsonl'));
  assert.equal(
    logFile({ DF_LAB_NAME: 'validator' }),
    join(home, '.local/share/defense-factory/labs/validator/ledger.jsonl'),
  );
  assert.throws(() => logFile({ DF_LAB_NAME: 'No Such Lab' }), /not a lab name/);
});

test('G41 M2.1: a signed-out reader gets no text of a proof, in the list or an export; a signed-in person gets all', async () => {
  const path = '/Users/example/private/fix.log';
  const proof = {
    plan: { createdAt: minute(1), files: ['lab-advisory.csv'], targets: [{ how: path }], digest: 'abc' },
    results: [
      {
        server: 'lab-a',
        pkg: 'rsync',
        fixedVersion: '3.4.1',
        status: 'fixed',
        checks: 1,
        note: `checked ${path}`,
      },
      {
        server: 'lab-b',
        pkg: 'rsync',
        fixedVersion: '3.4.1',
        status: 'not-fixed',
        checks: 3,
        note: `EACCES: ${path}`,
      },
    ],
    finishedAt: minute(2),
    openItems: [`lab-b: rsync. EACCES: ${path}`],
    approver: 'Ben Tan',
    critical: { why: [`rsync: read from ${path}`], receivedAt: minute(0) },
    scanner: { state: 'agrees', at: minute(3), note: `The scanner read ${path}` },
    summary: `The agent read ${path}`,
    leftOut: [{ kind: 'unread', what: path, servers: [], cves: [], note: path }],
    batches: [{ note: path }],
    undo: [
      {
        server: 'lab-b',
        pkg: 'rsync',
        transaction: 7,
        state: 'failed',
        packages: [],
        note: `EACCES: ${path}`,
      },
    ],
  } as unknown as LedgerEntry['proof'];
  put(text([entry(1, { kind: 'patched', proof })]));
  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const signedIn = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  const me = { 'x-df-session': 'token-1' };
  assert.ok(
    (await (await signedIn.call(LIST, me)).text()).includes(path),
    'a signed-in person reads the notes',
  );
  const myFile = await signedIn.call(`${LIST}/export`, { ...PAGE, ...me }, post(selection));
  assert.ok((await myFile.text()).includes(path), 'and exports them');
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ]) {
    assert.ok(!body.includes('/Users/'), `no path reaches a signed-out reader in ${what}`);
  }
  const line = (JSON.parse(list) as Page<LedgerEntry>).data[0];
  assert.deepEqual(
    line.proof?.results.map((r) => [r.server, r.status, r.note]),
    [
      ['lab-a', 'fixed', ''],
      ['lab-b', 'not-fixed', 'The work did not complete. Sign in to see why.'],
    ],
  );
  assert.equal(line.proof?.approver, 'Ben Tan', 'the approver is shown');
  assert.equal(line.proof?.summary, 'Sign in to read this note.');
  assert.equal(line.proof?.undo?.[0].note, 'The work did not complete. Sign in to see why.');
  // G42 M3.7 (row 63): the batches stay hidden from a signed-out reader, as `readerProof` does for a fix; a signed-in
  // person reads them.
  assert.equal(line.proof?.batches, undefined, 'the batches stay hidden from a signed-out reader');
  const mine = (JSON.parse(await (await signedIn.call(LIST, me)).text()) as Page<LedgerEntry>).data[0];
  assert.equal(mine.proof?.batches?.length, 1, 'a signed-in person reads the batches');
});

test('G42 M3.0: a signed-out reader gets only the safe fields of each per-kind proof, in the list or an export; a signed-in person gets all', async () => {
  // The per-kind proofs of a line (G42 M3): each one holds notes, names and text of this Mac. A kind reaches a
  // signed-out reader only through its own safe projection: `patch` (3.1), `rules` (3.2), `image` and `made` (3.3),
  // `tidy` (3.4), `containers` (3.5) and `functions` (3.6) are drawn from safe fields only, and the tests below check
  // each one.
  const path = '/Users/example/private/fix.log';
  const note = `Could not read ${path}`;
  const perKind = {
    rules: {
      results: [{ fix: 'tag', resource: `lab ${path}`, status: 'failed', note }],
      rows: [
        {
          rule: 's3_bucket_public',
          title: 'A bucket is public',
          severity: 'high',
          resource: path,
          before: 'FAIL',
          after: 'FAIL',
          picked: true,
        },
      ],
      startedAt: minute(1),
      finishedAt: minute(2),
      approver: 'Ben Tan',
      approval: 'HUMAN',
      doer: 'Prowler',
      reviewer: note,
    },
    containers: {
      results: [{ tag: 'app', newTag: 'app-new', status: 'failed', note }],
      images: [],
      startedAt: minute(1),
      finishedAt: minute(2),
      approver: 'Ben Tan',
      approval: 'HUMAN',
      doer: 'Docker',
      reviewer: note,
    },
    functions: {
      results: [{ name: 'fn', status: 'failed', note }],
      functions: [],
      startedAt: minute(1),
      finishedAt: minute(2),
      approver: 'Ben Tan',
      approval: 'HUMAN',
      doer: 'AWS Lambda',
      reviewer: note,
    },
    tidy: {
      results: [{ kind: 'disk', name: `vol ${path}`, monthly: 1, status: 'failed', note }],
      left: 1,
      startedAt: minute(1),
      finishedAt: minute(2),
      approver: 'Ben Tan',
      approval: 'HUMAN',
      doer: 'AWS Systems Manager',
      reviewer: note,
    },
  };
  const line = { ...entry(1, { kind: 'patched' }), ...perKind } as unknown as LedgerEntry;
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  const seen = {
    'the list': (JSON.parse(list) as Page<LedgerEntry>).data[0],
    'an export': (JSON.parse(file) as { entries: LedgerEntry[] }).entries[0],
  };
  for (const [what, row] of Object.entries(seen)) {
    assert.ok(
      !JSON.stringify(row).includes('/Users/'),
      `no path of this Mac reaches a signed-out reader in ${what}`,
    );
    // A rule fix's proof has its own safe projection (G42 M3 slice 3.2, FUTURE row 57): a rule id and the check's
    // words stay, and a title, a resource name and a note are hidden.
    assert.deepEqual(
      row,
      {
        ...entry(1, { kind: 'patched' }),
        rules: {
          results: [],
          rows: [
            {
              rule: 's3_bucket_public',
              title: HIDDEN_NOTE,
              severity: 'high',
              resource: HIDDEN_NOTE,
              before: 'FAIL',
              after: 'FAIL',
              picked: true,
            },
          ],
          startedAt: minute(1),
          finishedAt: minute(2),
          approver: 'Ben Tan',
          approval: 'HUMAN',
        },
        tidy: {
          results: [{ kind: 'disk', name: HIDDEN_NOTE, monthly: 1, status: 'failed', note: HIDDEN_NOTE }],
          left: 1,
          startedAt: minute(1),
          finishedAt: minute(2),
          approver: 'Ben Tan',
          approval: 'HUMAN',
          doer: '',
          reviewer: '',
        },
        // A container rebuild's proof has its own safe projection (G42 M3 slice 3.5, FUTURE row 61): the tags stay and
        // the note is hidden.
        containers: {
          results: [{ tag: 'app', newTag: 'app-new', status: 'failed', note: HIDDEN_NOTE }],
          images: [],
          startedAt: minute(1),
          finishedAt: minute(2),
          approver: 'Ben Tan',
          approval: 'HUMAN',
          doer: '',
          reviewer: '',
        },
        // A function fix's proof has its own safe projection (G42 M3 slice 3.6, FUTURE row 61): the function names stay
        // and the note is hidden.
        functions: {
          results: [{ name: 'fn', status: 'failed', note: HIDDEN_NOTE }],
          functions: [],
          startedAt: minute(1),
          finishedAt: minute(2),
          approver: 'Ben Tan',
          approval: 'HUMAN',
          doer: '',
          reviewer: '',
        },
      },
      `only the safe fields of the line stay in ${what}`,
    );
  }

  // A signed-in person reads and exports the line as it is: every one of the remaining proofs unchanged.
  const me = { 'x-df-session': 'token-1' };
  const signedIn = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  const mine = (JSON.parse(await (await signedIn.call(LIST, me)).text()) as Page<LedgerEntry>).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the line as it is');
  const myFile = (
    JSON.parse(await (await signedIn.call(`${LIST}/export`, { ...PAGE, ...me }, post(selection))).text()) as {
      entries: LedgerEntry[];
    }
  ).entries[0];
  assert.deepEqual(myFile, line, 'and exports it as it is');
});

test('#286: the reader’s proof keeps only a safe value in plan.files, cves, approval and undo.transaction', async () => {
  // A memory import takes any string in these four fields, and an import is a person's own file. So a path or a
  // note pasted into one of them must not reach a signed-out reader, in the list or in an export (#286).
  const secret = '/Users/example/notes/why-rsync.txt';
  const proofOf = (files: string[], cves: string[], approval: unknown, transaction: unknown) =>
    ({
      plan: { createdAt: minute(1), files, targets: [], digest: 'abc' },
      results: [
        {
          server: 'lab-a',
          pkg: 'rsync',
          fixedVersion: '3.4.1',
          status: 'not-fixed',
          checks: 1,
          cves,
          note: `checked ${secret}`,
        },
      ],
      finishedAt: minute(2),
      openItems: [],
      approval,
      undo: [{ server: 'lab-a', pkg: 'rsync', transaction, state: 'failed', packages: [], note: secret }],
    }) as unknown as LedgerEntry['proof'];
  const forged = proofOf(
    ['lab-advisory.csv', secret, '..', 'a b.csv', '../up.csv', 'C:\\Users\\x.csv'],
    ['CVE-2026-0007', secret, 'CVE-2026-12', 'see the note'],
    secret,
    secret,
  );
  const normal = proofOf(['lab-advisory.csv'], ['CVE-2026-0007', 'CVE-2026-123456'], 'HUMAN', 7);
  put(text([entry(1, { kind: 'patched', proof: forged }), entry(2, { kind: 'patched', proof: normal })]));

  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (
    await reader.call(`${LIST}/export`, PAGE, post(JSON.stringify({ selection: { ids: ['id-1'] } })))
  ).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ]) {
    assert.ok(!body.includes('/Users/'), `no path reaches a signed-out reader in ${what}`);
    assert.ok(!body.includes('C:'), `no path of another kind either, in ${what}`);
    assert.ok(!body.includes('see the note'), `no note reaches a signed-out reader in ${what}`);
  }

  // What a signed-out reader gets: a safe value in each of the four fields, and nothing else.
  const lines = (JSON.parse(list) as Page<LedgerEntry>).data;
  const seen = lines.find((l) => l.id === 'id-1')!.proof!;
  assert.deepEqual(seen.plan.files, ['lab-advisory.csv'], 'only a file name stays');
  assert.deepEqual(seen.results[0].cves, ['CVE-2026-0007'], 'only a CVE number stays');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.undo?.[0].transaction, 0, 'a transaction that is not a number is dropped');
  // A normal value passes unchanged.
  const was = lines.find((l) => l.id === 'id-2')!.proof!;
  assert.deepEqual(was.plan.files, ['lab-advisory.csv']);
  assert.deepEqual(was.results[0].cves, ['CVE-2026-0007', 'CVE-2026-123456']);
  assert.equal(was.approval, 'HUMAN');
  assert.equal(was.undo?.[0].transaction, 7);
  // A signed-in person still reads the imported line as it is: the check is the reader's view only.
  const signedIn = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  assert.ok((await (await signedIn.call(LIST, { 'x-df-session': 'token-1' })).text()).includes(secret));
});

test('#299: the reader’s proof checks the rest of the copied values too, by shape', async () => {
  // #298 closed four channels of #286. The other values that readerProof copies are checked too: a state, a status or
  // a mode is one of the known words; a time is a date; a server, a package, a version, a person and the tool that did
  // the work are names; the digest is hex. A memory import is a person's own file, so a path may sit in any of them.
  const secret = '/Users/example/notes/why-rsync.txt';
  const hex = 'ab'.repeat(32);
  const forged = {
    plan: { createdAt: secret, files: ['lab-advisory.csv'], targets: [], digest: `C:\\Users\\${secret}` },
    results: [
      {
        server: secret,
        pkg: `C:\\Users\\rsync`,
        fixedVersion: `../${secret}`,
        status: secret,
        checks: 1,
        note: '',
      },
    ],
    finishedAt: secret,
    openItems: [],
    mode: secret,
    approver: secret,
    secondApprover: secret,
    doer: secret,
    reviewer: secret,
    critical: { why: [], receivedAt: secret },
    scanner: { state: secret, at: secret, note: '' },
    undo: [{ server: secret, pkg: secret, transaction: 7, state: secret, packages: [], note: '' }],
  } as unknown as LedgerEntry['proof'];
  const normal = {
    plan: { createdAt: minute(1), files: ['lab-advisory.csv'], targets: [], digest: hex },
    results: [{ server: 'lab-a', pkg: 'rsync', fixedVersion: '3.4.1', status: 'fixed', checks: 1, note: '' }],
    finishedAt: minute(2),
    openItems: [],
    mode: 'LAB',
    approver: 'Asha Rao (Ops engineer)',
    secondApprover: 'Mei Lin (Manager)',
    doer: 'AWS Systems Manager, fixed command DefenseFactory-UpdatePackages',
    reviewer: 'Version read back from each server, then Amazon Inspector',
    critical: { why: [], receivedAt: minute(0) },
    scanner: { state: 'agrees', at: minute(3), note: '' },
    undo: [{ server: 'lab-a', pkg: 'rsync', transaction: 7, state: 'failed', packages: [], note: '' }],
  } as unknown as LedgerEntry['proof'];
  put(text([entry(1, { kind: 'patched', proof: forged }), entry(2, { kind: 'patched', proof: normal })]));

  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (
    await reader.call(`${LIST}/export`, PAGE, post(JSON.stringify({ selection: { ids: ['id-1'] } })))
  ).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ]) {
    assert.ok(!body.includes('/Users/'), `no path reaches a signed-out reader in ${what}`);
    assert.ok(!body.includes('C:'), `no path of another kind either, in ${what}`);
  }

  // What a signed-out reader gets: every value that is not of the known shape is gone.
  const lines = (JSON.parse(list) as Page<LedgerEntry>).data;
  const seen = lines.find((l) => l.id === 'id-1')!.proof!;
  assert.deepEqual(seen.results, [], 'a result whose own values are not names is not shown');
  assert.deepEqual(seen.undo, [], 'a roll-back whose own values are not names is not shown');
  assert.deepEqual(seen.plan.files, ['lab-advisory.csv'], 'a file name that is safe still stays');
  assert.equal(seen.plan.createdAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.plan.digest, '', 'a digest that is not hex is dropped');
  assert.equal(seen.finishedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.mode, undefined, 'a mode that is not MOCK or LAB is dropped');
  assert.equal(seen.approver, undefined, 'an approver that is not a name is dropped');
  assert.equal(seen.secondApprover, undefined, 'a second approver that is not a name is dropped');
  assert.equal(seen.doer, undefined, 'a doer that is not a name is dropped');
  assert.equal(seen.reviewer, undefined, 'a reviewer that is not a name is dropped');
  assert.equal(seen.critical, undefined, 'a notice time that is not a date drops the critical block');
  assert.equal(
    seen.scanner,
    undefined,
    'a scanner state and time that are not known words or dates drop the block',
  );

  // A normal value passes unchanged, including the long words that the lab writes.
  const was = lines.find((l) => l.id === 'id-2')!.proof!;
  assert.deepEqual(
    was.results.map((r) => [r.server, r.pkg, r.fixedVersion, r.status]),
    [['lab-a', 'rsync', '3.4.1', 'fixed']],
  );
  assert.equal(was.plan.createdAt, minute(1));
  assert.equal(was.plan.digest, hex);
  assert.equal(was.finishedAt, minute(2));
  assert.equal(was.mode, 'LAB');
  assert.equal(was.approver, 'Asha Rao (Ops engineer)');
  assert.equal(was.secondApprover, 'Mei Lin (Manager)');
  assert.equal(was.doer, 'AWS Systems Manager, fixed command DefenseFactory-UpdatePackages');
  assert.equal(was.reviewer, 'Version read back from each server, then Amazon Inspector');
  assert.equal(was.critical?.receivedAt, minute(0));
  assert.deepEqual([was.scanner?.state, was.scanner?.at], ['agrees', minute(3)]);
  assert.deepEqual(
    was.undo?.map((u) => [u.server, u.pkg, u.state]),
    [['lab-a', 'rsync', 'failed']],
  );
  // A signed-in person still reads the imported line as it is: the check is the reader's view only.
  const signedIn = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  assert.ok((await (await signedIn.call(LIST, { 'x-df-session': 'token-1' })).text()).includes(secret));
});

test('G42 M3.1: a signed-out reader gets only the safe fields of a patch proof, in the list and an export', async () => {
  // The patch proof of a line (FUTURE row 56) holds a failed install's note, which can name a path of this Mac. A
  // signed-out reader gets the server names, counts, states and times only, and every note says HIDDEN_NOTE; a state
  // or a result whose own values are not safe is not shown (#376).
  const path = '/Users/example/private/patch.log';
  const state = (server: string, at: string) => ({
    server,
    operation: 'Install',
    at,
    missing: 3,
    security: 1,
    installed: 40,
    restartPending: 1,
    failed: 0,
  });
  const forged = {
    before: [
      state(path, minute(1)),
      {
        server: 'lab-b',
        operation: path,
        at: path,
        missing: path,
        security: 4,
        installed: 0,
        restartPending: 0,
        failed: 2,
      },
      state('lab-a', minute(1)),
    ],
    after: [state('lab-a', minute(3))],
    results: [
      { server: path, status: 'installed', note: path },
      { server: 'lab-a', status: path, note: path },
      { server: 'lab-b', status: 'failed', note: `Could not read ${path}` },
    ],
    restart: false,
    patches: 98,
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  const line = entry(1, { kind: 'patched', patch: forged as unknown as LedgerEntry['patch'] });
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // What a signed-out reader gets: a name, a count, a state and a time, and a note that says nothing.
  const seen = (JSON.parse(list) as Page<LedgerEntry>).data[0].patch!;
  assert.deepEqual(
    seen.before,
    [
      { server: 'lab-b', missing: 0, security: 4, installed: 0, restartPending: 0, failed: 2 },
      state('lab-a', minute(1)),
    ],
    'a state without a safe name is dropped; an operation, a time and a count that are not safe are dropped',
  );
  assert.deepEqual(seen.after, [state('lab-a', minute(3))]);
  assert.deepEqual(seen.results, [{ server: 'lab-b', status: 'failed', note: HIDDEN_NOTE }]);
  assert.equal(seen.restart, false);
  assert.equal(seen.patches, 98);
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, undefined, 'a doer that is not a name is dropped');
  assert.equal(seen.reviewer, undefined, 'a reviewer that is not a name is dropped');

  // A signed-in person still reads the line as it is: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the patch proof as it is');
});

test('G42 M3.2: a signed-out reader gets only the safe fields of a rule fix’s proof, in the list and an export', async () => {
  // The rule fix's proof (FUTURE row 57) holds each finding's title and resource name, and a failed fix's note: all can
  // name a path of this Mac. A signed-out reader gets the rule ids, the words of a check, the counts, the times and the
  // approver only, and every note, title and resource name says HIDDEN_NOTE; a row or a result whose own values are not
  // safe is not shown (#376).
  const path = '/Users/example/private/rules.log';
  const row = (more: Partial<Record<string, unknown>> = {}) => ({
    rule: 's3_bucket_object_versioning',
    title: 'S3 buckets have versioning turned on',
    severity: 'medium',
    resource: 'sample-lab-bucket-a',
    before: 'FAIL',
    after: 'PASS',
    picked: true,
    ...more,
  });
  const forged = {
    results: [
      { fix: 'bucket-versioning', resource: path, status: 'fixed', note: path },
      { fix: path, resource: 'sample-lab-bucket-a', status: 'fixed', note: path },
      { fix: 'bucket-versioning', resource: 'sample-lab-bucket-a', status: path, note: path },
      {
        fix: 'protect-stack',
        resource: 'sample-lab-stack',
        status: 'fixed',
        note: `Could not read ${path}`,
      },
    ],
    rows: [
      row({ rule: path, title: path, resource: path }),
      row({ before: path }),
      row({ after: path, picked: path }),
      row({
        rule: 'ec2_instance_detailed_monitoring_enabled',
        title: path,
        severity: path,
        resource: path,
        after: 'FAIL',
        picked: false,
      }),
    ],
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  const line = entry(1, { kind: 'rule-fix', rules: forged as unknown as LedgerEntry['rules'] });
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // What a signed-out reader gets: a fix id, a resource name, a state, a rule id, the check's words, and a note that
  // says nothing.
  const seen = (JSON.parse(list) as Page<LedgerEntry>).data[0].rules!;
  assert.deepEqual(seen.results, [
    { fix: 'protect-stack', resource: 'sample-lab-stack', status: 'fixed', note: HIDDEN_NOTE },
  ]);
  assert.deepEqual(seen.rows, [
    {
      rule: 'ec2_instance_detailed_monitoring_enabled',
      title: HIDDEN_NOTE,
      severity: 'info',
      resource: HIDDEN_NOTE,
      before: 'FAIL',
      after: 'FAIL',
      picked: false,
    },
  ]);
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, undefined, 'the drawer draws no doer for a rule fix');
  assert.equal(seen.reviewer, undefined, 'the drawer draws no reviewer for a rule fix');

  // A signed-in person still reads the line as it is: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the rule proof as it is');
});

test('G42 M3.3: a signed-out reader gets only the safe fields of an image proof and a made image', async () => {
  // The image proof of a replace or a roll-back (FUTURE row 58) holds image names, before and after states, and a
  // failed server's note, which can name a path of this Mac. A signed-out reader gets the kind's words, image names,
  // states, counts and times only, and every note says HIDDEN_NOTE; a value whose own shape is not safe is not shown.
  const path = '/Users/example/private/image.log';
  const patch = (server: string, more: Partial<Record<string, unknown>> = {}) => ({
    server,
    operation: 'Install',
    at: minute(1),
    missing: 3,
    security: 1,
    installed: 40,
    restartPending: 0,
    failed: 0,
    ...more,
  });
  const image = {
    kind: 'replace',
    image: 'defense-factory-image-20260201-010101',
    results: [
      {
        server: path,
        from: 'base image',
        to: 'defense-factory-image-20260201-010101',
        status: 'replaced',
        note: path,
      },
      { server: 'lab-a', from: path, to: 'base image', status: 'replaced', note: path },
      {
        server: 'lab-b',
        from: 'base image',
        to: 'defense-factory-image-20260201-010101',
        status: path,
        note: path,
      },
      {
        server: 'lab-c',
        from: 'base image',
        to: 'defense-factory-image-20260201-010101',
        status: 'failed',
        note: `Could not read ${path}`,
      },
    ],
    before: [
      { server: path, image: path, patch: patch(path) },
      { server: 'lab-a', image: path },
      {
        server: 'lab-c',
        image: 'base image',
        patch: patch('lab-c', { operation: path, at: path, missing: path }),
      },
      { server: 'lab-d', image: 'defense-factory-image-20260201-010101', patch: patch('lab-d') },
      // A safe row whose patch state names a path: the state is not shown.
      { server: 'lab-e', image: 'defense-factory-image-20260201-010101', patch: patch(path) },
    ],
    after: [{ server: 'lab-c', image: 'defense-factory-image-20260201-010101', patch: patch('lab-c') }],
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  // A proof whose kind is not one of the two is not shown at all: there is no safe way to label it.
  const wrongKind = { ...image, kind: path };
  const made = {
    image: 'defense-factory-image-20260201-010101',
    ok: true,
    online: true,
    finishedAt: minute(2),
  };
  const lines = [
    entry(1, { kind: 'image-replace', image: image as unknown as LedgerEntry['image'] }),
    entry(2, {
      kind: 'image-replace',
      image: wrongKind as unknown as LedgerEntry['image'],
      made: { image: `ami-${path}`, ok: false, online: false, finishedAt: path },
    }),
    entry(3, { kind: 'image-made', made }),
  ];
  put(text(lines));

  const selection = JSON.stringify({ selection: { ids: ['id-1', 'id-2', 'id-3'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // A result, a before state and an image whose own values are not safe are not shown; every note says nothing.
  const rows = (JSON.parse(list) as Page<LedgerEntry>).data;
  const seen = rows.find((l) => l.id === 'id-1')!.image!;
  assert.equal(seen.kind, 'replace');
  assert.equal(seen.image, image.image);
  assert.deepEqual(seen.results, [
    { server: 'lab-c', from: 'base image', to: image.image, status: 'failed', note: HIDDEN_NOTE },
  ]);
  assert.deepEqual(seen.before, [
    {
      server: 'lab-c',
      image: 'base image',
      patch: { server: 'lab-c', missing: 0, security: 1, installed: 40, restartPending: 0, failed: 0 },
    },
    { server: 'lab-d', image: image.image, patch: patch('lab-d') },
    { server: 'lab-e', image: image.image },
  ]);
  assert.deepEqual(seen.after, [{ server: 'lab-c', image: image.image, patch: patch('lab-c') }]);
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, '', 'the drawer draws no doer for an image proof');
  assert.equal(seen.reviewer, '', 'the drawer draws no reviewer for an image proof');

  // A made image keeps the image name, the two states and the time; an image that is not a name keeps none.
  const good = rows.find((l) => l.id === 'id-3')!.made!;
  assert.deepEqual(good, made);
  const bad = rows.find((l) => l.id === 'id-2')!;
  assert.ok(!('image' in bad), 'a proof whose kind is not a replace or a roll-back is not shown');
  assert.deepEqual(bad.made, { image: '', ok: false, online: false, finishedAt: '' });

  // A signed-in person still reads the lines as they are: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data;
  const byId = (a: LedgerEntry, b: LedgerEntry): number => a.id.localeCompare(b.id);
  assert.deepEqual(
    [...mine].sort(byId).map((l) => [l.id, l.image, l.made]),
    [...lines].sort(byId).map((l) => [l.id, l.image, l.made]),
  );
});

test('G42 M3.4: a signed-out reader gets only the safe fields of a tidy-up’s proof', async () => {
  // A tidy-up's proof (FUTURE row 59) holds leftover names and notes, which can name a path of this Mac. A signed-out
  // reader gets the kind's word, a status, the money as a number, counts and times only; every resource name and note
  // says HIDDEN_NOTE; a row or a value whose own shape is not safe is not shown.
  const path = '/Users/example/private/cost.log';
  const tidy = {
    results: [
      // A kind that is not a known word is not shown.
      { kind: path, name: `vol ${path}`, monthly: 1, status: 'deleted', note: path },
      // A status that is not a known word is not shown.
      { kind: 'disk', name: `vol ${path}`, monthly: 0.1, status: path, note: path },
      // A safe row keeps its kind, status and money; its name and note say nothing.
      {
        kind: 'snapshot',
        name: `vol ${path}`,
        monthly: 0.05,
        status: 'failed',
        note: `Could not read ${path}`,
      },
      // Money that is not a number that is not negative becomes 0.
      { kind: 'disk', name: 'sample-leftover-disk', monthly: -1, status: 'deleted', note: '' },
    ],
    left: path,
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  const line = entry(1, { kind: 'tidied', tidy: tidy as unknown as LedgerEntry['tidy'] });
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // What a signed-out reader gets: a known kind, a known status, the money and a hidden name and note.
  const seen = (JSON.parse(list) as Page<LedgerEntry>).data[0].tidy!;
  assert.deepEqual(seen.results, [
    { kind: 'snapshot', name: HIDDEN_NOTE, monthly: 0.05, status: 'failed', note: HIDDEN_NOTE },
    { kind: 'disk', name: HIDDEN_NOTE, monthly: 0, status: 'deleted', note: HIDDEN_NOTE },
  ]);
  assert.equal(seen.left, 0, 'a count that is not a whole number becomes 0');
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, '', 'the drawer draws no doer for a tidy-up');
  assert.equal(seen.reviewer, '', 'the drawer draws no reviewer for a tidy-up');

  // A signed-in person still reads the line as it is: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the tidy-up proof as it is');
});

test('G42 M3.5: a signed-out reader gets only the safe fields of a container rebuild’s proof', async () => {
  // A container rebuild's proof (FUTURE row 61) holds image tags, library names and versions, and the advisory feed,
  // which can name a path of this Mac. A signed-out reader gets the tags as names, the library names and versions, the
  // state's word, the counts and times only; the feed and every note say HIDDEN_NOTE; a result, an image or a row whose
  // own shape is not safe is not shown.
  const path = '/Users/example/private/containers.log';
  const row = (name: string, was: string, now: string, trivy: string, alas: string, state: string) => ({
    name,
    was,
    now,
    trivy,
    alas,
    state,
  });
  const containers = {
    results: [
      // A tag that is not a name is not shown.
      { tag: path, newTag: 'app-new', status: 'rebuilt', note: path },
      // A status that is not a known word is not shown.
      { tag: 'app', newTag: 'app-new', status: path, note: path },
      // A safe result keeps its tags and its status; its note says nothing.
      { tag: 'app', newTag: 'app-new', status: 'rebuilt', note: `Wrote ${path}` },
    ],
    images: [
      // An image without safe tags has no row to show.
      {
        tag: path,
        newTag: 'app-new',
        base: '',
        oldDigest: '',
        newDigest: '',
        before: 1,
        after: 1,
        scanned: true,
        baseNow: '',
        baseOk: true,
        rows: [],
        feed: path,
      },
      {
        tag: 'app',
        newTag: 'app-new',
        base: path,
        oldDigest: path,
        newDigest: path,
        // A count that is not a whole number that is not negative becomes 0.
        before: -1,
        after: 0,
        scanned: true,
        baseNow: path,
        baseOk: true,
        rows: [
          // A library row whose own values are not of the known shapes is not shown.
          row(`lib ${path}`, '3.0.1-1', '3.0.9-1', '3.0.9-1', '3.0.9-1', 'fixed'),
          row('sample-openssl-libs', path, '3.0.9-1', '3.0.9-1', '3.0.9-1', 'fixed'),
          row('sample-glibc', '2.34-1', '3.0.9-1', '3.0.9-1', '3.0.9-1', path),
          row('sample-now-bad', '1.0-1', path, '1.0-2', '1.0-2', 'fixed'),
          row('sample-trivy-bad', '1.0-1', '1.0-2', path, '1.0-2', 'fixed'),
          row('sample-alas-bad', '1.0-1', '1.0-2', '1.0-2', path, 'fixed'),
          // A safe row keeps its versions and its state.
          row('sample-zlib', '1.2.11-1', '3.0.9-1', '3.0.9-1', '3.0.9-1', 'fixed'),
        ],
        feed: `Advisories from ${path}`,
      },
    ],
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  const line = entry(1, {
    kind: 'container-fix',
    containers: containers as unknown as LedgerEntry['containers'],
  });
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // What a signed-out reader gets: the safe result and image, and only the safe library row.
  const seen = (JSON.parse(list) as Page<LedgerEntry>).data[0].containers!;
  assert.deepEqual(seen.results, [{ tag: 'app', newTag: 'app-new', status: 'rebuilt', note: HIDDEN_NOTE }]);
  assert.deepEqual(seen.images, [
    {
      tag: 'app',
      newTag: 'app-new',
      base: '',
      oldDigest: '',
      newDigest: '',
      before: 0,
      after: 0,
      scanned: true,
      baseNow: '',
      baseOk: true,
      rows: [
        {
          name: 'sample-zlib',
          was: '1.2.11-1',
          now: '3.0.9-1',
          trivy: '3.0.9-1',
          alas: '3.0.9-1',
          state: 'fixed',
        },
      ],
      feed: HIDDEN_NOTE,
    },
  ]);
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, '', 'the drawer draws no doer for a container rebuild');
  assert.equal(seen.reviewer, '', 'the drawer draws no reviewer for a container rebuild');

  // A signed-in person still reads the line as it is: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the container proof as it is');
});

test('G42 M3.6: a signed-out reader gets only the safe fields of a function fix’s proof', async () => {
  // A function fix's proof (FUTURE row 61) holds function names, runtimes, library names and versions, and the advisory
  // feed, which can name a path of this Mac. A signed-out reader gets the function names as names, the runtimes, the
  // library names and versions, the states, the counts and times only; the feed and every note say HIDDEN_NOTE; a
  // result, a function, a runtime or a row whose own shape is not safe is not shown.
  const path = '/Users/example/private/functions.log';
  const row = (
    name: string,
    was: string,
    now: string,
    inside: string,
    trivy: string,
    osv: string,
    state: string,
  ) => ({
    name,
    was,
    now,
    inside,
    trivy,
    osv,
    ids: ['SAMPLE-CVE-21'],
    state,
  });
  const functions = {
    results: [
      // A function name that is not a name is not shown.
      { name: path, status: 'done', note: path },
      // A status that is not a known word is not shown.
      { name: 'sample-fn', status: path, note: path },
      // A safe result keeps its name and its status; its note says nothing.
      { name: 'sample-fn', status: 'done', note: `Wrote ${path}` },
    ],
    functions: [
      // A function without a safe name has no row to show.
      {
        name: path,
        oldSha: '',
        newSha: '',
        scanned: true,
        invoked: true,
        osvOk: true,
        libs: [],
        left: 0,
        feed: path,
      },
      {
        name: 'sample-fn-old-runtime',
        oldSha: path,
        newSha: path,
        scanned: true,
        invoked: true,
        osvOk: true,
        runtime: { was: 'python3.8', now: 'python3.13', inside: '3.13', to: 'python3.13', state: 'fixed' },
        libs: [],
        // A count that is not a whole number that is not negative becomes 0.
        left: -1,
        feed: `Advisories from ${path}`,
      },
      {
        name: 'sample-fn-old-library',
        oldSha: 'a1b2c3d4e5f6',
        newSha: 'a1b2c3ffffff',
        scanned: true,
        invoked: false,
        osvOk: false,
        // A runtime whose own values are not safe is not shown at all.
        runtime: { was: path, now: 'python3.13', inside: '3.13', to: 'python3.13', state: 'fixed' },
        libs: [
          // A library row whose own values are not of the known shapes is not shown.
          row(`lib ${path}`, '1.26.4', '1.26.19', '1.26.19', '1.26.19', '1.26.19', 'fixed'),
          row('sample-was-bad', path, '1.26.19', '1.26.19', '1.26.19', '1.26.19', 'fixed'),
          row('sample-now-bad', '1.26.4', path, '1.26.19', '1.26.19', '1.26.19', 'fixed'),
          row('sample-inside-bad', '1.26.4', '1.26.19', path, '1.26.19', '1.26.19', 'fixed'),
          row('sample-trivy-bad', '1.26.4', '1.26.19', '1.26.19', path, '1.26.19', 'fixed'),
          row('sample-osv-bad', '1.26.4', '1.26.19', '1.26.19', '1.26.19', path, 'fixed'),
          row('sample-state-bad', '1.26.4', '1.26.19', '1.26.19', '1.26.19', '1.26.19', path),
          // A safe row keeps its versions, what the function says, and its state.
          row('sample-urllib3', '1.26.4', '1.26.19', '1.26.19', '1.26.19', '1.26.19', 'fixed'),
        ],
        left: 2,
        feed: 'Sample advisory data. Nothing real ran.',
      },
      // A runtime that is unsafe in any one of now, inside, to or state is not shown at all.
      ...(['now', 'inside', 'to', 'state'] as const).map((bad) => ({
        name: `sample-fn-bad-${bad}`,
        oldSha: '',
        newSha: '',
        scanned: true,
        invoked: true,
        osvOk: true,
        runtime: {
          was: 'python3.8',
          now: 'python3.13',
          inside: '3.13',
          to: 'python3.13',
          state: 'fixed',
          [bad]: path,
        },
        libs: [],
        left: 0,
        feed: 'Sample advisory data. Nothing real ran.',
      })),
    ],
    startedAt: path,
    finishedAt: minute(2),
    approver: path,
    approval: path,
    doer: path,
    reviewer: path,
  };
  const line = entry(1, {
    kind: 'function-fix',
    functions: functions as unknown as LedgerEntry['functions'],
  });
  put(text([line]));

  const selection = JSON.stringify({ selection: { ids: ['id-1'] } });
  const reader = live();
  const list = await (await reader.call(LIST)).text();
  const file = await (await reader.call(`${LIST}/export`, PAGE, post(selection))).text();
  for (const [what, body] of [
    ['the list', list],
    ['an export', file],
  ])
    assert.ok(!body.includes('/Users/'), `no path of this Mac reaches a signed-out reader in ${what}`);

  // What a signed-out reader gets: the safe result and the six safe functions, with only the safe library row.
  const seen = (JSON.parse(list) as Page<LedgerEntry>).data[0].functions!;
  assert.deepEqual(seen.results, [{ name: 'sample-fn', status: 'done', note: HIDDEN_NOTE }]);
  assert.deepEqual(seen.functions, [
    {
      name: 'sample-fn-old-runtime',
      oldSha: '',
      newSha: '',
      scanned: true,
      invoked: true,
      osvOk: true,
      runtime: { was: 'python3.8', now: 'python3.13', inside: '3.13', to: 'python3.13', state: 'fixed' },
      libs: [],
      left: 0,
      feed: HIDDEN_NOTE,
    },
    {
      name: 'sample-fn-old-library',
      oldSha: '',
      newSha: '',
      scanned: true,
      invoked: false,
      osvOk: false,
      libs: [
        {
          name: 'sample-urllib3',
          was: '1.26.4',
          now: '1.26.19',
          inside: '1.26.19',
          trivy: '1.26.19',
          osv: '1.26.19',
          ids: [],
          state: 'fixed',
        },
      ],
      left: 2,
      feed: HIDDEN_NOTE,
    },
    // Each of the four runtimes above is unsafe in one field: the function is shown, its runtime is not.
    ...['now', 'inside', 'to', 'state'].map((bad) => ({
      name: `sample-fn-bad-${bad}`,
      oldSha: '',
      newSha: '',
      scanned: true,
      invoked: true,
      osvOk: true,
      libs: [],
      left: 0,
      feed: HIDDEN_NOTE,
    })),
  ]);
  assert.equal(seen.startedAt, '', 'a time that is not a date is dropped');
  assert.equal(seen.finishedAt, minute(2));
  assert.equal(seen.approver, undefined, 'a person that is not a name is dropped');
  assert.equal(seen.approval, undefined, 'an approval that is not a known state is dropped');
  assert.equal(seen.doer, '', 'the drawer draws no doer for a function fix');
  assert.equal(seen.reviewer, '', 'the drawer draws no reviewer for a function fix');

  // A signed-in person still reads the line as it is: the check is the reader's view only.
  const mine = (
    JSON.parse(
      await (
        await live(fakeBridge(person('Mei Tan', 'manager')).ask).call(LIST, { 'x-df-session': 'token-1' })
      ).text(),
    ) as Page<LedgerEntry>
  ).data[0];
  assert.deepEqual(mine, line, 'a signed-in person gets the function proof as it is');
});

test('G42 M3.8: a signed-out reader’s who facets and filter count only the names that reader can see', async () => {
  // A line's only link to a person can be inside a per-kind proof that a signed-out reader does not get: a patch
  // approval that is not a safe name (here a joint approval, as a dictated one may read), and a whole image proof
  // that the reader is not shown at all. Such a name is no facet of the reader's, and the reader's filter finds no
  // line by it. A name the reader does see, and the signed-in view, stay as they are (#384).
  const joint = 'Asha Rao & Ben Tan (joint approval)';
  const inHiddenImage = 'Sam Approver';
  const seenApprover = 'Mei Lin (Manager)';
  const patch = (approver: string) =>
    ({
      before: [],
      after: [],
      results: [],
      restart: false,
      patches: 2,
      startedAt: minute(1),
      finishedAt: minute(2),
      approver,
      approval: 'HUMAN',
      doer: '',
      reviewer: '',
    }) as unknown as LedgerEntry['patch'];
  const lines = [
    entry(1, { kind: 'patched', who: 'Ben Tan', patch: patch(joint) }),
    entry(2, {
      kind: 'image-replace',
      who: 'Dev Kumar',
      // A proof of a kind the reader is not shown at all: its approver goes with it.
      image: {
        kind: 'delete',
        image: 'sample-lab-image',
        results: [],
        before: [],
        after: [],
        startedAt: minute(1),
        finishedAt: minute(2),
        approver: inHiddenImage,
        approval: 'HUMAN',
        doer: '',
        reviewer: '',
      } as unknown as LedgerEntry['image'],
    }),
    entry(3, { kind: 'patched', who: 'Asha Rao', patch: patch(seenApprover) }),
  ];
  put(text(lines));

  // One lab answers both people, so one person's kept answer is never handed to the other: a call with no session
  // is the signed-out reader's, one with `me` is the signed-in person's.
  const s = live(fakeBridge(person('Mei Tan', 'manager')).ask);
  const me = { 'x-df-session': 'token-1' };
  const body = await (await s.call(LIST)).text();
  for (const name of [joint, inHiddenImage])
    assert.ok(!body.includes(name), `the reader's line does not hold ${name}`);

  const who = async (query = '', mine: Record<string, string> = {}) =>
    (await (await s.call(`${LIST}/facets${query}`, mine)).json()) as Facets;
  const found = async (name: string, mine: Record<string, string> = {}) => {
    const r = await s.call(`${LIST}?limit=200&who=${encodeURIComponent(joinValues([name]))}`, mine);
    assert.equal(r.status, 200, name);
    return ((await r.json()) as Page<LedgerEntry>).total;
  };
  const exportLines = async (selection: unknown, mine: Record<string, string> = {}) => {
    const r = await s.call(`${LIST}/export`, { ...PAGE, ...mine }, post(JSON.stringify({ selection })));
    assert.equal(r.status, 200);
    return ((await r.json()) as { entries: LedgerEntry[] }).entries;
  };

  assert.deepEqual((await who()).facets.who, [
    { value: 'Asha Rao', count: 1 },
    { value: 'Ben Tan', count: 1 },
    { value: 'Dev Kumar', count: 1 },
    { value: seenApprover, count: 1 },
  ]);
  assert.equal(await found(joint), 0, 'a name in a hidden patch approval finds no line');
  assert.equal(await found(inHiddenImage), 0, 'a name in a hidden image proof finds no line');
  assert.equal(await found(seenApprover), 1, 'a name the reader sees still finds its line');

  // A signed-in person's facets and filter are unchanged: both names are on the line, as they always were.
  assert.deepEqual(
    (await who('', me)).facets.who,
    ['Asha Rao', joint, 'Ben Tan', 'Dev Kumar', seenApprover, inHiddenImage].map((value) => ({
      value,
      count: 1,
    })),
  );
  assert.equal(await found(joint, me), 1);
  assert.equal(await found(inHiddenImage, me), 1);

  // The answer a server keeps is one person's: the signed-in person, the reader, then the signed-in person again,
  // each asking for the line by the hidden name.
  assert.equal(await found(joint, me), 1);
  assert.equal(await found(joint), 0, 'the reader is not handed the signed-in answer');
  assert.equal(await found(joint, me), 1);

  // The same for the facets of a ticked name and for an export's selection: the reader's counts and lines are made
  // of what the reader sees. The signed-in person gets the line.
  const byJoint = `?who=${encodeURIComponent(joinValues([joint]))}`;
  const none = await who(byJoint);
  assert.deepEqual(none.facets.kind, [], 'no kind counts a line the reader cannot see');
  assert.equal(none.total, 0);
  assert.equal((await who(byJoint, me)).total, 1);
  const selection = { all: true, query: { who: joinValues([joint]) }, except: [], rev: none.rev };
  assert.deepEqual(await exportLines(selection), [], 'the reader exports no line by a hidden name');
  assert.equal((await exportLines(selection, me)).length, 1);
});
