// The page's one door to the server. Run: node --test (from console/web).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDoor, DoorError, newKey, NO_ANSWER } from './door.ts';

interface Call {
  url: string;
  init: RequestInit;
}
function fake(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const ask = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return answer();
  }) as typeof fetch;
  return { ask, calls };
}
const headers = (call: Call): Record<string, string> => call.init.headers as Record<string, string>;

test('a GET carries the sample person and nothing else; a POST carries the page header, JSON and the key', async () => {
  const { ask, calls } = fake(() => Response.json({ ok: 1 }));
  const door = createDoor({ base: 'http://127.0.0.1:4408', ask });
  assert.deepEqual(await door.get('/v1/meta'), { ok: 1 });
  assert.equal(calls[0].url, 'http://127.0.0.1:4408/v1/meta');
  assert.deepEqual([calls[0].init.method, headers(calls[0])], ['GET', {}]);

  // The person is fixed when the door is made: a page has one person for its whole life.
  const named = createDoor({ base: 'http://127.0.0.1:4408', ask, person: 'Ben Tan' });
  await named.get('/v1/meta');
  assert.deepEqual(headers(calls[1]), { 'x-df-person': 'Ben Tan' });

  await named.post('/v1/lines/commands/edit', { input: 1 }, 'key-0123456789abcdef');
  assert.equal(calls[2].init.method, 'POST');
  assert.equal(calls[2].init.body, '{"input":1}');
  assert.deepEqual(headers(calls[2]), {
    'content-type': 'application/json',
    'x-df-console': 'page',
    'idempotency-key': 'key-0123456789abcdef',
    'x-df-person': 'Ben Tan',
  });
  // A read with a body has no key.
  await door.post('/v1/lines/entries/export', {});
  assert.equal('idempotency-key' in headers(calls[3]), false);
});

test("a refusal is an error with the server's own words and its status", async () => {
  const cases: [Response, number, RegExp][] = [
    [
      Response.json({ error: 'Your role may not do this.' }, { status: 403 }),
      403,
      /^Your role may not do this\.$/,
    ],
    [Response.json({ error: { deep: 1 } }, { status: 500 }), 500, /could not answer/],
    [new Response('<html>', { status: 502 }), 502, /could not answer/],
    [new Response('not json', { status: 200 }), 200, /not JSON/],
  ];
  for (const [response, status, words] of cases) {
    const door = createDoor({ base: '', ask: fake(() => response).ask });
    await assert.rejects(door.get('/x'), (error: unknown) => {
      assert.ok(error instanceof DoorError);
      assert.equal(error.status, status);
      assert.match(error.message, words);
      return true;
    });
  }
});

test('contact: any answer is contact, also a refusal; no answer is not. A listener hears each change once', async () => {
  let up = true;
  let time = 1000;
  const { ask } = fake(() => {
    if (!up) throw new TypeError('fetch failed');
    return Response.json({ error: 'no' }, { status: 403 });
  });
  const door = createDoor({ base: '', ask, now: () => time });
  let heard = 0;
  const stop = door.subscribe(() => (heard += 1));
  assert.deepEqual(door.contact(), { ok: true, last: null });

  await assert.rejects(door.get('/x'), { message: 'no' });
  assert.deepEqual([door.contact(), heard], [{ ok: true, last: 1000 }, 0]);

  up = false;
  time = 2000;
  await assert.rejects(door.get('/x'), (error: unknown) => {
    assert.ok(error instanceof DoorError);
    assert.deepEqual([error.status, error.message], [0, NO_ANSWER]);
    return true;
  });
  await assert.rejects(door.get('/x'));
  // The time of the last answer stays: it is what the banner shows.
  assert.deepEqual([door.contact(), heard], [{ ok: false, last: 1000 }, 1]);

  up = true;
  time = 3000;
  await assert.rejects(door.get('/x'), { message: 'no' });
  assert.deepEqual([door.contact(), heard], [{ ok: true, last: 3000 }, 2]);
  stop();
  up = false;
  await assert.rejects(door.get('/x'));
  assert.equal(heard, 2);
});

test('an idempotency key has the form that the server accepts, and is new each time', () => {
  const keys = new Set(Array.from({ length: 100 }, newKey));
  assert.equal(keys.size, 100);
  for (const key of keys) assert.match(key, /^[A-Za-z0-9_-]{16,64}$/);
});
