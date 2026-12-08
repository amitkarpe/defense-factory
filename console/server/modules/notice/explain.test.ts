// Goal F, milestone 2 (#467): the console asks the bridge to explain one row. The console makes no AWS call: its only door is the bridge.
// The facts that go are the row's own fields (contract/explain.ts `aiFacts`); the reply is the reader's text and its trace id.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiFacts } from '../../../contract/explain.ts';
import { checkExplainFacts } from '../../../../app/src/core/explainfacts.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { noticeModule, readNotice } from './index.ts';

const TRACE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const csv = 'cve,package\nCVE-2026-0001,curl-minimal\n';
const row = () => readNotice('lab-advisory.csv', csv);
const asPerson = { ...PAGE, 'x-df-session': 'mei-token' };
const WHAT = [
  { label: 'What', lines: [{ text: 'One server needs a fix.', source: 'row field: servers_needing_fix' }] },
];

function live(reply: () => Response | Promise<Response>) {
  const fb = fakeBridge(() =>
    fb.calls.at(-1)!.url.endsWith('/api/signin/me') ? person('Mei Lin', 'manager')() : reply(),
  );
  return { fb, s: server('LIVE', fb.ask, undefined, [noticeModule()]) };
}
const asked = (fb: ReturnType<typeof fakeBridge>) =>
  fb.calls.filter((c) => !c.url.endsWith('/api/signin/me'));

test('the facts of a row are the fixed shape the bridge accepts, and nothing else of the row', () => {
  const facts = aiFacts(row());
  assert.deepEqual(checkExplainFacts(facts), facts);
  assert.deepEqual(Object.keys(facts).sort(), [
    'for_a_person',
    'kind',
    'name',
    'not_on_any_server',
    'packages',
    'rows_read',
    'servers_fixed',
    'servers_needing_fix',
    'state',
  ]);
});

test('LIVE: the console asks the bridge for one row, once, and returns the text with its trace id (no other call)', async () => {
  const { fb, s } = live(() => Response.json({ by: 'reader', parts: WHAT, trace: TRACE, agent: 'x' }));
  const r = await s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { by: 'reader', parts: WHAT, trace: TRACE });
  const calls = asked(fb);
  assert.equal(calls.length, 1, 'one call to the bridge, no other door');
  assert.equal(calls[0].method, 'POST');
  assert.ok(calls[0].url.endsWith('/api/explain'));
  assert.deepEqual(JSON.parse(calls[0].body ?? ''), { facts: aiFacts(row()) });
  assert.ok(
    calls.every((c) => c.url.startsWith('http://127.0.0.1:4401/')),
    'every call goes to the bridge',
  );
});

test('LIVE: the usage under an answer is the model and whole token counts from the bridge, plus the seconds the console waited; a bad usage is dropped', async () => {
  const usage = { model: 'claude-sonnet-5-5', tokensIn: 1610, tokensOut: 69 };
  const ok = live(() => Response.json({ by: 'reader', parts: WHAT, trace: TRACE, usage }));
  const r = (await (
    await ok.s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })))
  ).json()) as {
    usage?: { model: string; tokensIn: number; tokensOut: number; seconds: number };
  };
  assert.deepEqual({ ...r.usage, seconds: 0 }, { ...usage, seconds: 0 });
  assert.equal(typeof r.usage?.seconds, 'number');
  for (const bad of [
    { ...usage, model: '<b>x</b>' },
    { ...usage, tokensIn: -1 },
    { ...usage, tokensOut: 1.5 },
    { model: 'm' },
    'text',
  ]) {
    const one = live(() => Response.json({ by: 'reader', parts: WHAT, trace: TRACE, usage: bad }));
    const got = (await (
      await one.s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })))
    ).json()) as object;
    assert.ok(!('usage' in got), `a bad usage is dropped: ${JSON.stringify(bad)}`);
  }
});

test('LIVE: a reply with no sourced line is refused; a line with no source is dropped; a trace that is not 32 hex letters is dropped', async () => {
  const line = (text: unknown, source: unknown) => ({ label: 'What', lines: [{ text, source }] });
  for (const bad of [
    {},
    { by: 'fields', parts: WHAT },
    { by: 'reader', text: 'Old shape: text only, no source.' },
    { by: 'reader', parts: [] },
    { by: 'reader', parts: [line('No source.', '')] },
    { by: 'reader', parts: [line('', 'row field: name')] },
    { by: 'reader', parts: [line('x'.repeat(401), 'row field: name')] },
    { by: 'reader', parts: [line(5, 'row field: name')] },
    { by: 'reader', parts: [{ label: 'Anything', lines: WHAT[0].lines }] },
  ]) {
    const { s } = live(() => Response.json(bad));
    const r = await s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })));
    assert.equal(r.status, 503, JSON.stringify(bad));
  }
  // One line has a source and one has none: only the first is passed on.
  const mixed = [{ label: 'What', lines: [...WHAT[0].lines, { text: 'No source.', source: ' ' }] }];
  const one = live(() => Response.json({ by: 'reader', parts: mixed, trace: '<script>' }));
  const r = await one.s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })));
  assert.deepEqual(await r.json(), { by: 'reader', parts: WHAT, trace: '' });
});

test('LIVE: no facts is a 400 before the bridge is asked; a signed-out reader cannot ask; MOCK has no reader', async () => {
  const { fb, s } = live(() => Response.json({ by: 'reader', parts: WHAT, trace: TRACE }));
  assert.equal((await s.call('/v1/notice/explain', asPerson, post('{}'))).status, 400);
  assert.equal(asked(fb).length, 0);
  const out = await s.call('/v1/notice/explain', PAGE, post(JSON.stringify({ facts: aiFacts(row()) })));
  assert.ok([401, 403].includes(out.status), String(out.status));
  assert.equal(asked(fb).length, 0);
  const mock = server('MOCK', undefined, undefined, [noticeModule()]);
  const m = await mock.call('/v1/notice/explain', PAGE, post(JSON.stringify({ facts: aiFacts(row()) })));
  assert.ok([401, 403, 409].includes(m.status), String(m.status));
});

test('LIVE: a notice that was read is listed, with its state, newest first (Goal N, item 7)', async () => {
  const { fb, s } = live(() =>
    Response.json({ itemCount: 0, match: { groups: [], needsPerson: [], notHere: [] } }),
  );
  const before = (await (await s.call('/v1/notice/samples', asPerson)).json()) as {
    data?: unknown[];
    total?: number;
  };
  assert.equal((before.data ?? []).length, 0, 'nothing read yet: an empty list');
  for (const name of ['pasted.csv', 'mail.eml'])
    await s.call(
      '/v1/notice/match',
      asPerson,
      post(JSON.stringify({ files: [{ name, text: 'cve,package\nCVE-2026-0001,curl-minimal\n' }] })),
    );
  assert.ok(asked(fb).length >= 2);
  const after = (await (await s.call('/v1/notice/samples', asPerson)).json()) as {
    data: { id: string; stateText: string }[];
  };
  assert.deepEqual(
    after.data.map((r) => r.id),
    ['mail.eml', 'pasted.csv'],
  );
  assert.ok(after.data.every((r) => r.stateText.length > 0));
});

test('Goal Q (#594): "Save as note" sends the bridge the name of its own answer and no words; a made-up name is refused', async () => {
  const answerId = '0f8fad5b-d9cb-469f-a165-70867728950e';
  const { fb, s } = live(() =>
    Response.json({ by: 'reader', parts: WHAT, trace: TRACE, answerId, ok: true }),
  );
  const r = await s.call('/v1/notice/explain', asPerson, post(JSON.stringify({ facts: aiFacts(row()) })));
  assert.equal(((await r.json()) as { answerId?: string }).answerId, answerId);
  const before = asked(fb).length;
  const keyed = (n: number) => ({ ...asPerson, 'idempotency-key': `note-key-${n}-000000000000` });
  const bad = await s.call(
    '/v1/notice/commands/note',
    keyed(1),
    post(JSON.stringify({ input: { answerId: 'my own words' } })),
  );
  assert.equal(bad.status, 400);
  assert.equal(asked(fb).length, before, 'nothing reached the bridge');
  const saved = await s.call(
    '/v1/notice/commands/note',
    keyed(2),
    post(JSON.stringify({ input: { answerId, words: 'extra' } })),
  );
  assert.equal(saved.status, 200);
  const sent = asked(fb).at(-1)!;
  assert.ok(sent.url.endsWith('/api/notes/save'));
  assert.deepEqual(JSON.parse(sent.body ?? ''), { answerId });
});
