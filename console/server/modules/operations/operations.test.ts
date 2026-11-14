// The Operations pages (docs/foundation/M4.md): MOCK equals the old card's sample; LIVE equals the bridge's read
// route, asked with the person's session; nothing changes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CARDS } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { BRIDGE_FAILED, NO_BRIDGE } from '../../kernel/bridge.ts';
import { fakeBridge, person, server } from '../../test/app.ts';
import { operationsModule } from './index.ts';

/** `due` follows the clock when nothing ran yet: the rest must be equal. */
const steady = (answer: unknown) => ({ ...(answer as object), due: undefined });

test('MOCK: each page equals the old card’s sample, for a reader', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  for (const card of CARDS) {
    const r = await s.call(`/v1/operations/${card}`);
    assert.equal(r.status, 200, card);
    const answer = (await r.json()) as { checked?: boolean };
    assert.deepEqual(steady(answer), steady(JSON.parse(JSON.stringify(sampleOps[card]()))), card);
    // A fresh sample has no check yet: the server ran the sample's own check once (M4.md, decision 2).
    if ('checked' in answer) assert.equal(answer.checked, true, card);
  }
});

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
  const off = await s.call('/v1/operations/patching');
  assert.equal(off.status, 503);
  assert.equal(
    ((await off.json()) as { error: string }).error,
    NO_BRIDGE,
    'a refused connection is the only "does not answer"',
  );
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
  // A signed-out reader never sees the bridge's words (they can hold a file path): the bridge did answer, so it
  // says "could not do this", never "does not answer" (#253, finding 1).
  const unsigned = await live.call('/v1/operations/images');
  assert.equal(unsigned.status, 503);
  assert.equal(((await unsigned.json()) as { error: string }).error, BRIDGE_FAILED);
  // A bridge that answered with no words of its own did answer too: still not "does not answer".
  const mute = fakeBridge(() =>
    mute.calls.at(-1)!.url.endsWith('/api/signin/me')
      ? person('Mei Lin', 'manager')()
      : new Response('<html>bad gateway</html>', { status: 502 }),
  );
  const quiet = server('LIVE', mute.ask, undefined, [operationsModule()]);
  const plain = await quiet.call('/v1/operations/patching', { 'x-df-session': 'mei-token' });
  assert.equal(plain.status, 503);
  assert.equal(((await plain.json()) as { error: string }).error, BRIDGE_FAILED);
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
