// Safety rule (docs/TESTING.md): path and secret redaction. A signed-out reader (the AI path has no person) gets only the safe
// fields of a proof, in the list and in an export; a signed-in person gets all. Cut down from the full file on main:
// only the cases that no browser step reaches (a proof with crafted values needs a crafted log).
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import { can } from '../../kernel/auth.ts';
import type { Page } from '../../kernel/list.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { auditModule, HIDDEN_NOTE } from './index.ts';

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
type Lab = ReturnType<typeof live>;

const LIST = '/v1/audit/entries';
const put = (text: string): void => writeFileSync(FILE, text);
const gone = (): void => rmSync(FILE, { force: true });
const entryLine = (entry: LedgerEntry): string => JSON.stringify({ type: 'entry', entry });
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
const text = (entries: LedgerEntry[]): string => entries.map(entryLine).join('\n') + '\n';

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

test('Goal Q (#594): the earlier decisions come from the log; a reader gets no path through them', async () => {
  const path = '/Users/example/private/fix.log';
  const results = [
    {
      server: 'lab-a',
      pkg: 'rsync',
      fixedVersion: '3.4.1',
      status: 'fixed',
      cves: ['CVE-2026-1000'],
      checks: 1,
      note: path,
    },
  ];
  const proof = {
    plan: { createdAt: minute(1), files: [], targets: [], digest: 'abc' },
    results,
    finishedAt: minute(2),
    openItems: [path],
  } as unknown as LedgerEntry['proof'];
  const declined = entry(2, {
    kind: 'declined',
    outcome: `Nothing ran. Reason: ${path}. Not fixed: CVE-2026-1000`,
  });
  put(text([entry(1, { kind: 'approved', proof }), declined, entry(3, { kind: 'declined', mode: 'MOCK' })]));
  const s = live();
  try {
    const answer = await ask<{ data: { entryId: string; kind: string }[] }>(s, '/v1/audit/decided');
    assert.deepEqual(
      answer.data.map((d) => `${d.entryId} ${d.kind}`),
      ['id-2 declined', 'id-1 fixed'],
    );
    assert.ok(!JSON.stringify(answer).includes(path));
  } finally {
    gone();
  }
});
