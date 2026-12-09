// Safety rule (docs/TESTING.md): Redaction and fail closed: the Costs list-file path is for a signed-in person only; a bridge that does not answer is a 503.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// The Operations pages (docs/foundation/M4.md): MOCK equals the old card's sample; LIVE equals the bridge's read
// route, asked with the person's session; nothing changes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARDS } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { fakeBridge, person, server } from '../../test/app.ts';
import { operationRows, secondOutcomes } from './commands.ts';
import type { RequestView } from '../../kernel/journal.ts';
import { operationsModule } from './index.ts';

/** `due` follows the clock when nothing ran yet: the rest must be equal. */
const steady = (answer: unknown) => ({ ...(answer as object), due: undefined });

test('LIVE: each page is the bridge’s read route, with the session; a bridge that does not answer or whose read fails is a 503', async () => {
  // An answer as the bridge gives it: one server never scanned. The console passes it as it is.
  const fromLab = {
    servers: [{ server: 'lab-a', missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 }],
    missing: [],
    patches: 0,
    set: '',
    summary: 'Not scanned yet.',
    schedule: null,
    due: { at: '2026-11-13T01:00:00.000Z', overdue: true },
  };
  let down = false;
  const fb = fakeBridge(() => {
    if (fb.calls.at(-1)!.url.endsWith('/api/signin/me')) return person('Mei Lin', 'manager')();
    return down ? Promise.reject(new Error('down')) : Response.json(fromLab);
  });
  const s = server('LIVE', fb.ask, undefined, [operationsModule()]);
  for (const card of CARDS) {
    const r = await s.call(`/v1/operations/${card}`, { 'x-df-session': 'mei-token' });
    assert.equal(r.status, 200, card);
    assert.deepEqual(await r.json(), fromLab, card);
  }
  assert.deepEqual(
    fb.calls
      .filter((c) => !c.url.endsWith('/api/signin/me'))
      .map((c) => [c.method, c.url.replace(/^http:\/\/[^/]+/, ''), c.headers['x-df-session']]),
    CARDS.map((card) => ['GET', `/api/${card}`, 'mei-token']),
  );
  down = true;
  assert.equal((await s.call('/v1/operations/patching')).status, 503);
  // The bridge answers, but its AWS read failed: an error in the bridge's own words (M4.md, decision 4).
  const failed = fakeBridge(() =>
    failed.calls.at(-1)!.url.endsWith('/api/signin/me')
      ? person('Mei Lin', 'manager')()
      : Response.json({ error: 'AWS did not answer in time.' }, { status: 502 }),
  );
  const live = server('LIVE', failed.ask, undefined, [operationsModule()]);
  const r = await live.call('/v1/operations/images', { 'x-df-session': 'mei-token' });
  assert.equal(r.status, 503);
  assert.equal(((await r.json()) as { error: string }).error, 'AWS did not answer in time.');
  // A signed-out reader never sees the bridge's words (they can hold a file path): "could not do this",
  // not "does not answer" — the bridge did answer (#253).
  const unsigned = await live.call('/v1/operations/images');
  assert.equal(unsigned.status, 503);
  assert.equal(
    ((await unsigned.json()) as { error: string }).error,
    'The bridge on this Mac could not do this.',
  );
  // An answer without words, or one nobody can read, is still an answer: "could not do this" for everyone.
  for (const odd of [
    Response.json({}, { status: 502 }),
    new Response('<html>Bad Gateway</html>', { status: 502 }),
  ]) {
    const silent = fakeBridge(() =>
      silent.calls.at(-1)!.url.endsWith('/api/signin/me') ? person('Mei Lin', 'manager')() : odd.clone(),
    );
    const on = server('LIVE', silent.ask, undefined, [operationsModule()]);
    for (const headers of [{ 'x-df-session': 'mei-token' }, {}] as Record<string, string>[]) {
      const r2 = await on.call('/v1/operations/images', headers);
      assert.equal(r2.status, 503, odd.statusText);
      assert.equal(
        ((await r2.json()) as { error: string }).error,
        'The bridge on this Mac could not do this.',
      );
    }
  }
});

test('LIVE: the Costs answer names its list file only to a signed-in person, never to a signed-out reader (#265)', async () => {
  const costs = {
    checked: true,
    mine: [],
    others: [],
    listFile: '~/.local/share/defense-factory/labs/fixer/costs/list-for-the-owner.txt',
  };
  const fb = fakeBridge(() =>
    fb.calls.at(-1)!.url.endsWith('/api/signin/me') ? person('Mei Lin', 'manager')() : Response.json(costs),
  );
  const s = server('LIVE', fb.ask, undefined, [operationsModule()]);
  const signedIn = (await (
    await s.call('/v1/operations/costs', { 'x-df-session': 'mei-token' })
  ).json()) as Record<string, unknown>;
  assert.equal(signedIn.listFile, costs.listFile, 'a signed-in person still sees where the list is');
  const signedOut = await s.call('/v1/operations/costs');
  assert.equal(signedOut.status, 200);
  const body = (await signedOut.json()) as Record<string, unknown>;
  assert.equal('listFile' in body, false, 'a signed-out reader gets no file path');
  assert.equal(JSON.stringify(body).includes('/'), false, 'no path text anywhere in the answer');
  assert.equal(body.checked, true, 'the rest of the answer is unchanged');
});

// Goal N (#577): a row that did not run says why; an older request that waits while a newer one exists says so.
test('rows that did not run say why, in plain words', () => {
  const req = (id: string, seq: number, state: string, result: unknown): RequestView => ({
    id,
    seq,
    target: 'patching:install',
    state: state as RequestView['state'],
    askedBy: 'A',
    askedAt: '2026-11-24T10:00:00Z',
    decidedBy: null,
    result,
    input: {},
  });
  const rows = operationRows('operations.patch-install', [
    req('c', 3, 'done', { jobId: 'j' }),
    req('b', 2, 'failed', { error: 'Weekly patching is running on these servers. Wait until it is done.' }),
    req('a', 1, 'asked', null),
  ]);
  assert.equal(rows[0].said, undefined);
  assert.equal(rows[1].said, 'Weekly patching is running on these servers. Wait until it is done.');
  assert.match(rows[2].said ?? '', /newer request already does this/);
});

test('the row of a change that only records a line never says that something started', () => {
  const done: RequestView = {
    id: 'd',
    seq: 1,
    target: 'Decline a critical fix',
    state: 'done',
    askedBy: 'A',
    askedAt: '2026-12-09T10:00:00Z',
    decidedBy: 'B',
    result: null,
    input: { pendingId: 'one' },
  };
  const words = ['fix-decline', 'fix-decline-second', 'notice-answer', 'notice-replied'].map(
    (name) => operationRows(`operations.${name}`, [done])[0].stateText,
  );
  assert.deepEqual(words, [
    'Decline recorded',
    'Decline recorded',
    'Confirmation recorded',
    'Reply recorded',
  ]);
  assert.equal(operationRows('operations.patch-install', [done])[0].stateText, 'Started on the bridge');
});

test('two requests with the same target but another input are not marked as replaced', () => {
  const req = (id: string, seq: number, input: unknown): RequestView => ({
    id,
    seq,
    target: 'Second approval of a critical fix',
    state: 'asked',
    askedBy: 'A',
    askedAt: '2026-11-24T10:00:00Z',
    decidedBy: null,
    result: null,
    input,
  });
  const rows = operationRows('operations.patch-install', [
    req('b', 2, { pendingId: 'two' }),
    req('a', 1, { pendingId: 'one' }),
  ]);
  assert.equal(rows[1].said, undefined, 'another fix is not a newer request for this one');
  const same = operationRows('operations.patch-install', [
    req('b', 2, { pendingId: 'one' }),
    req('a', 1, { pendingId: 'one' }),
  ]);
  assert.match(same[1].said ?? '', /newer request already does this/);
});

// Goal O (#592): the first row of a critical fix must not keep waiting after the second approval was declined.
test('a declined second approval ends the first row; a started fix stays started', () => {
  const req = (id: string, state: string, result: unknown, input: unknown): RequestView => ({
    id,
    seq: 1,
    target: 'critical fix',
    state: state as RequestView['state'],
    askedBy: 'A',
    askedAt: '2026-12-08T10:00:00Z',
    decidedBy: null,
    result,
    input,
  });
  const first = req('first', 'done', { pendingId: 'p1' }, {});
  const row = (seconds: RequestView[], declines: RequestView[]) =>
    operationRows('operations.fix-run', [first], null, secondOutcomes(seconds, declines))[0];
  // Without a decline, a second approval that failed still turns the first row to "Did not start".
  assert.equal(row([req('f', 'failed', null, { pendingId: 'p1' })], []).stateText, 'Did not start');
  const decline = (state: string) => req('d', state, null, { pendingId: 'p1' });
  assert.equal(row([], [decline('asked')]).stateText, 'Waits for a second manager');
  assert.equal(row([], [decline('failed')]).stateText, 'Waits for a second manager');
  assert.deepEqual(
    [row([], [decline('done')]).state, row([], [decline('done')]).stateText],
    ['declined', 'Declined'],
  );
  assert.equal(row([req('s', 'failed', null, { pendingId: 'p1' })], [decline('done')]).stateText, 'Declined');
  // A later refused duplicate (newest first, as the journal lists them) does not hide an unknown or running result.
  for (const state of ['unknown', 'started', 'approved']) {
    const history = ['failed', state].map((s) => req(s, s, null, { pendingId: 'p1' }));
    assert.equal(row(history, [decline('done')]).state, state);
  }
  // A fix that started, runs, or has an unknown result is never hidden behind "Declined".
  for (const state of ['done', 'unknown', 'started', 'approved']) {
    assert.equal(row([req('s', state, null, { pendingId: 'p1' })], [decline('done')]).state, state);
  }
});

test('a declined row offers no second approval and does not replace an older waiting request', () => {
  const req = (id: string, seq: number, state: string, result: unknown): RequestView => ({
    id,
    seq,
    target: 'critical fix',
    state: state as RequestView['state'],
    askedBy: 'A',
    askedAt: '2026-12-08T10:00:00Z',
    decidedBy: null,
    result,
    input: {},
  });
  const [newer, older] = operationRows(
    'operations.fix-run',
    [req('new', 2, 'done', { pendingId: 'p1' }), req('old', 1, 'asked', null)],
    null,
    new Map([['p1', 'declined']]),
  );
  assert.equal(newer.state, 'declined');
  assert.equal(newer.pendingId, undefined);
  assert.equal(older.said, undefined);
});
