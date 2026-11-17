// The fixed changes of Patching (docs/foundation/M5.md, slice 1). MOCK: the old card's sample does the work.
// LIVE: the one bridge route of the closed list, with the session of the person who decided; the bridge's words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type {
  Containers,
  Costs,
  Functions,
  Images,
  OperationRow,
  Patching,
  Rules,
} from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { automationModule } from '../automation/index.ts';
import { HIDDEN_ERROR, operationsModule } from './index.ts';

type Answer = {
  status: number;
  data: { command?: { id: string; state: string; result: unknown }; error?: string };
};
let n = 0;
const key = () => `operations-key-${String(++n).padStart(4, '0')}`;
const sender =
  (s: ReturnType<typeof server>, who: (name: string) => Record<string, string>) =>
  async (path: string, name: string, body: unknown): Promise<Answer> => {
    const r = await s.call(
      path,
      { ...PAGE, ...who(name), 'idempotency-key': key() },
      post(JSON.stringify(body)),
    );
    return { status: r.status, data: (await r.json()) as Answer['data'] };
  };

test('MOCK: one person scans at once; an install waits for a second person, and the sample does the work', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name): Record<string, string> =>
    name ? { 'x-df-person': encodeURIComponent(name) } : {},
  );
  const job = async (id: string) => {
    const r = await s.call(`/v1/operations/patching/jobs/${id}`);
    const j = (await r.json()) as { state: string };
    if (!j.state) throw new Error(`${r.status} ${JSON.stringify(j)}`);
    return j;
  };

  assert.equal((await send('/v1/operations/commands/patch-scan', '', { input: {} })).status, 403, 'a reader');
  // A check only reads: the person who asks runs it, with no second look.
  const scan = await send('/v1/operations/commands/patch-scan', 'Ben Tan', { input: {} });
  assert.equal(scan.data.command?.state, 'done', JSON.stringify(scan));
  const scanJob = (scan.data.command?.result as { jobId: string }).jobId;
  assert.equal((await job(scanJob)).state, 'running');
  assert.equal((await job(scanJob)).state, 'done');

  const card = (await (await s.call('/v1/operations/patching')).json()) as Patching;
  assert.ok(card.patches > 0);
  const input = { set: card.set, restart: false };
  const asked = await send('/v1/operations/commands/patch-install', 'Ben Tan', { input });
  assert.equal(asked.data.command?.state, 'asked');
  const id = asked.data.command!.id;
  assert.equal(sampleOps.patching().patches, card.patches, 'asking changes nothing');
  assert.equal(
    (await send('/v1/operations/approvals/patch-install', 'Ben Tan', { command: id })).status,
    403,
  );
  assert.equal(
    (await send('/v1/operations/approvals/patch-install', 'Asha Rao', { command: id })).status,
    403,
  );
  const done = await send('/v1/operations/approvals/patch-install', 'Mei Lin', { command: id });
  assert.equal(done.data.command?.state, 'done');
  const installJob = (done.data.command?.result as { jobId: string }).jobId;
  while ((await job(installJob)).state === 'running');
  assert.equal(sampleOps.patching().patches, 0, 'the sample installed every missing patch');

  // A list that changed since the person saw it: the sample's own words, and the request did not start.
  const stale = await send('/v1/operations/commands/patch-install', 'Ben Tan', { input });
  const late = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: stale.data.command!.id,
  });
  assert.equal(late.data.command?.state, 'failed');
  assert.match(String((late.data.command?.result as { error: string }).error), /No patch is missing/);

  const rows = ((await (await s.call('/v1/operations/requests')).json()) as { data: OperationRow[] }).data;
  assert.deepEqual(rows.map((r) => [r.name, r.askedBy, r.decidedBy, r.stateText]).sort(), [
    ['Install the missing patches', 'Ben Tan', 'Mei Lin', 'Did not start'],
    ['Install the missing patches', 'Ben Tan', 'Mei Lin', 'Started on the bridge'],
    ['Scan for missing patches', 'Ben Tan', 'Ben Tan', 'Started on the bridge'],
  ]);
  assert.ok(rows.some((r) => r.jobId === installJob));
});

// After the test above: the sample's servers are patched, so an image can be made (the old card's own rule).
test('MOCK: Images — make, replace, roll back and delete old, each with the second look; the sample does the work', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name): Record<string, string> => ({ 'x-df-person': encodeURIComponent(name) }));
  const card = async () => (await (await s.call('/v1/operations/images')).json()) as Images;
  /** Ben asks, Mei decides, and the page follows the job to its end. */
  const run = async (name: string, input: unknown) => {
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(asked.data.command?.state, 'asked', JSON.stringify(asked));
    const id = asked.data.command!.id;
    assert.equal((await send(`/v1/operations/approvals/${name}`, 'Ben Tan', { command: id })).status, 403);
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', { command: id });
    const jobId = (done.data.command?.result as { jobId?: string } | null)?.jobId;
    assert.ok(jobId, JSON.stringify(done));
    let job: { state: string; ok?: boolean };
    do job = (await (await s.call(`/v1/operations/images/jobs/${jobId}`)).json()) as typeof job;
    while (job.state === 'running');
    return job;
  };

  assert.equal((await card()).cannotMake, '');
  await run('image-make', {});
  const made = await card();
  assert.ok(made.newest);
  assert.deepEqual(made.replace, ['sample-server-b', 'sample-server-a'], 'the old card’s order');
  // A replace names the newest image the person saw; anything else is refused before it is asked.
  assert.equal((await send('/v1/operations/commands/image-replace', 'Ben Tan', { input: {} })).status, 400);
  await run('image-replace', { image: made.newest });
  const replaced = await card();
  assert.deepEqual(replaced.replace, []);
  assert.equal(replaced.rollback.length, 2);
  await run('image-rollback', {});
  assert.deepEqual((await card()).rollback, []);
  // A second image a second later: the first one is old, and no server runs from it.
  await new Promise((r) => setTimeout(r, 1100));
  await run('image-make', {});
  assert.deepEqual((await card()).old, [made.newest]);
  await run('image-delete', {});
  assert.deepEqual((await card()).old, []);
  const rows = ((await (await s.call('/v1/operations/requests')).json()) as { data: OperationRow[] }).data;
  assert.deepEqual(
    rows
      .filter((r) => r.action.startsWith('operations.image-'))
      .map((r) => [r.name, r.decidedBy, r.stateText]),
    [
      ['Delete old images', 'Mei Lin', 'Started on the bridge'],
      ['Make this month’s image', 'Mei Lin', 'Started on the bridge'],
      ['Roll back servers', 'Mei Lin', 'Started on the bridge'],
      ['Replace servers with the newest image', 'Mei Lin', 'Started on the bridge'],
      ['Make this month’s image', 'Mei Lin', 'Started on the bridge'],
    ],
  );
});

test('MOCK: Rules and Costs — a check runs at once for the one who asks; a fix or a tidy-up waits for a manager', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name): Record<string, string> => ({ 'x-df-person': encodeURIComponent(name) }));
  const read = async <T>(path: string) => (await (await s.call(path)).json()) as T;
  const follow = async (card: string, jobId: string) => {
    let job: { state: string };
    do job = await read<typeof job>(`/v1/operations/${card}/jobs/${jobId}`);
    while (job.state === 'running');
  };
  const decide = async (name: string, input: unknown) => {
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(asked.data.command?.state, 'asked', JSON.stringify(asked));
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', {
      command: asked.data.command!.id,
    });
    assert.equal(done.data.command?.state, 'done', JSON.stringify(done));
    return (done.data.command!.result as { jobId: string }).jobId;
  };

  const check = await send('/v1/operations/commands/rule-check', 'Ben Tan', { input: {} });
  assert.equal(check.data.command?.state, 'done', JSON.stringify(check));
  await follow('rules', (check.data.command!.result as { jobId: string }).jobId);
  const rules = await read<Rules>('/v1/operations/rules');
  const fixes = rules.offers!.filter((o) => o.ticked).map((o) => o.fix);
  assert.ok(fixes.length && rules.fresh && rules.set);
  for (const bad of [[], ['rm -rf'], 'close-inbound'])
    assert.equal(
      (await send('/v1/operations/commands/rule-fix', 'Ben Tan', { input: { set: rules.set, fixes: bad } }))
        .status,
      400,
    );
  await follow('rules', await decide('rule-fix', { set: rules.set, fixes }));
  const fixed = await read<Rules>('/v1/operations/rules');
  assert.ok(!fixed.offers!.some((o) => fixes.includes(o.fix)), 'the chosen fixes are done');

  // The cost check answers the card at once: done, with no job.
  const costCheck = await send('/v1/operations/commands/cost-check', 'Ben Tan', { input: {} });
  assert.equal(costCheck.data.command?.state, 'done');
  const costs = await read<Costs>('/v1/operations/costs');
  assert.ok(costs.mine!.length && costs.set);
  await follow('costs', await decide('cost-tidy', { set: costs.set }));
  assert.deepEqual((await read<Costs>('/v1/operations/costs')).mine, []);
});

test('MOCK: Containers and Functions — a check runs at once; a rebuild or a fix waits for a manager', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule()]);
  const send = sender(s, (name): Record<string, string> => ({ 'x-df-person': encodeURIComponent(name) }));
  const read = async <T>(path: string) => (await (await s.call(path)).json()) as T;
  const follow = async (card: string, jobId: string) => {
    let job: { state: string };
    do job = await read<typeof job>(`/v1/operations/${card}/jobs/${jobId}`);
    while (job.state === 'running');
  };
  for (const [card, check, change] of [
    ['containers', 'container-check', 'container-rebuild'],
    ['functions', 'function-check', 'function-fix'],
  ] as const) {
    const ran = await send(`/v1/operations/commands/${check}`, 'Ben Tan', { input: {} });
    assert.equal(ran.data.command?.state, 'done', JSON.stringify(ran));
    await follow(card, (ran.data.command!.result as { jobId: string }).jobId);
    const before = await read<Containers | Functions>(`/v1/operations/${card}`);
    assert.ok(before.fresh && before.set && before.offers!.length, card);
    const asked = await send(`/v1/operations/commands/${change}`, 'Ben Tan', { input: { set: before.set } });
    assert.equal(asked.data.command?.state, 'asked');
    assert.equal(
      (await send(`/v1/operations/approvals/${change}`, 'Ben Tan', { command: asked.data.command!.id }))
        .status,
      403,
    );
    const done = await send(`/v1/operations/approvals/${change}`, 'Mei Lin', {
      command: asked.data.command!.id,
    });
    await follow(card, (done.data.command!.result as { jobId: string }).jobId);
    assert.deepEqual(
      (await read<Containers | Functions>(`/v1/operations/${card}`)).offers,
      [],
      `${card}: done`,
    );
  }
});

test('LIVE: each change posts its one bridge route with the decider’s session; a refusal keeps the bridge’s words', async () => {
  const PEOPLE: Record<string, () => Response> = {
    'ben-token': person('Ben Tan', 'ops'),
    'mei-token': person('Mei Lin', 'manager'),
  };
  let refuse = false;
  const fb = fakeBridge(() => {
    const call = fb.calls.at(-1)!;
    if (call.url.endsWith('/api/signin/me')) return PEOPLE[call.headers['x-df-session']]();
    if (refuse)
      return Response.json(
        { error: 'The list of patches changed. Scan again, then approve.' },
        { status: 409 },
      );
    return Response.json({ jobId: '0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40' });
  });
  const s = server('LIVE', fb.ask, undefined, [operationsModule()]);
  const send = sender(s, (name) => ({ 'x-df-session': name === 'Ben Tan' ? 'ben-token' : 'mei-token' }));
  const posts = () =>
    fb.calls
      .filter((c) => c.method === 'POST' && !c.url.endsWith('/api/signin/me'))
      .map((c) => [c.url.replace(/^http:\/\/[^/]+/, ''), c.headers['x-df-session'], c.body]);

  const scan = await send('/v1/operations/commands/patch-scan', 'Ben Tan', { input: {} });
  assert.equal(scan.data.command?.state, 'done', JSON.stringify(scan));
  // A window reason from the person who asks is dropped: only the approving manager may give one (#264).
  const input = { set: 'digest-1', restart: true, windowReason: 'Urgent fix' };
  const asked = await send('/v1/operations/commands/patch-install', 'Ben Tan', { input });
  assert.equal(asked.data.command?.state, 'asked');
  assert.deepEqual(posts(), [['/api/patching/scan', 'ben-token', '{}']], 'asking posts nothing');
  const done = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: asked.data.command!.id,
  });
  assert.equal(done.data.command?.state, 'done');
  assert.deepEqual(posts().at(-1), [
    '/api/patching/install',
    'mei-token',
    JSON.stringify({ set: 'digest-1', restart: true }),
  ]);

  // The approving manager's own reason (Goal 42, slice 4.4: ADR 0010) goes with the approval as `windowReason`.
  const urgent = await send('/v1/operations/commands/patch-install', 'Ben Tan', {
    input: { set: 'digest-1', restart: true },
  });
  const withReason = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: urgent.data.command!.id,
    decision: { windowReason: 'The patch cannot wait' },
  });
  assert.equal(withReason.data.command?.state, 'done');
  assert.deepEqual(posts().at(-1), [
    '/api/patching/install',
    'mei-token',
    JSON.stringify({ set: 'digest-1', restart: true, windowReason: 'The patch cannot wait' }),
  ]);
  // The server keeps the 200-character limit that the page's field also has.
  const tooLong = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: urgent.data.command!.id,
    decision: { windowReason: 'x'.repeat(201) },
  });
  assert.equal(tooLong.status, 400);

  refuse = true;
  const again = await send('/v1/operations/commands/patch-install', 'Ben Tan', { input });
  const failed = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: again.data.command!.id,
  });
  assert.equal(failed.data.command?.state, 'failed');
  assert.deepEqual(failed.data.command?.result, {
    error: 'The list of patches changed. Scan again, then approve.',
  });
  // The Requests list and one request (#276): a signed-out reader sees that the command failed, never its words
  // (they can name a file on this Mac); a signed-in person sees them. Name, state and time stay for both.
  const words = 'The list of patches changed. Scan again, then approve.';
  for (const [who, headers, said] of [
    ['signed in', { 'x-df-session': 'ben-token' }, words],
    ['signed out', PAGE, HIDDEN_ERROR],
  ] as const) {
    const listBody = await (await s.call('/v1/operations/requests', headers)).text();
    const row = (JSON.parse(listBody) as { data: OperationRow[] }).data.find(
      (r) => r.command === again.data.command!.id,
    );
    assert.equal(row?.said, said, `${who}: the list`);
    assert.equal(row?.state, 'failed', `${who}: the state stays`);
    assert.ok(row?.askedAt, `${who}: the time stays`);
    const one = (await (await s.call(`/v1/operations/requests/${row!.id}`, headers)).json()) as OperationRow;
    assert.equal(one.said, said, `${who}: one request`);
    assert.equal(listBody.includes(words), who === 'signed in', `${who}: the raw words in the list body`);
  }
  // The job read route is the bridge's, with the session; a job id that is not one is refused here.
  refuse = false;
  const r = await s.call('/v1/operations/patching/jobs/0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40', {
    'x-df-session': 'ben-token',
  });
  assert.equal(r.status, 200);
  assert.equal(
    fb.calls.at(-1)!.url.replace(/^http:\/\/[^/]+/, ''),
    '/api/patching/jobs/0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40',
  );
  assert.equal((await s.call('/v1/operations/patching/jobs/x', { 'x-df-session': 'ben-token' })).status, 400);

  // Images (slice 2): each change posts its one route with the decider's session and the exact input.
  for (const [name, path, input] of [
    ['image-make', '/api/images/make', {}],
    ['image-replace', '/api/images/replace', { image: 'defense-factory-image-20261114-040000' }],
    ['image-rollback', '/api/images/rollback', {}],
    ['image-delete', '/api/images/delete', {}],
    ['rule-fix', '/api/rules/fix', { set: 'digest-2', fixes: ['close-inbound'] }],
    ['cost-tidy', '/api/costs/tidy', { set: 'digest-3' }],
    ['container-rebuild', '/api/containers/rebuild', { set: 'digest-4' }],
    ['function-fix', '/api/functions/fix', { set: 'digest-5' }],
  ] as const) {
    const before = posts().length;
    const asked = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input });
    assert.equal(posts().length, before, `asking ${name} posts nothing`);
    const done = await send(`/v1/operations/approvals/${name}`, 'Mei Lin', {
      command: asked.data.command!.id,
    });
    assert.equal(done.data.command?.state, 'done', name);
    assert.deepEqual(posts().at(-1), [path, 'mei-token', JSON.stringify(input)]);
  }
  // A check only reads: the one who asks runs it, with their own session.
  for (const [name, path] of [
    ['rule-check', '/api/rules/check'],
    ['cost-check', '/api/costs/check'],
    ['container-check', '/api/containers/check'],
    ['function-check', '/api/functions/check'],
  ] as const) {
    const ran = await send(`/v1/operations/commands/${name}`, 'Ben Tan', { input: {} });
    assert.equal(ran.data.command?.state, 'done', name);
    assert.deepEqual(posts().at(-1), [path, 'ben-token', '{}']);
  }
  const imageJob = await s.call('/v1/operations/images/jobs/0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40', {
    'x-df-session': 'ben-token',
  });
  assert.equal(imageJob.status, 200);
  assert.equal(
    fb.calls.at(-1)!.url.replace(/^http:\/\/[^/]+/, ''),
    '/api/images/jobs/0b7c2b1e-3f7a-4a51-9a3e-2d8f1c6b5a40',
  );
});

test('MOCK: the approval GET carries the saved window and whether the request restarts (Goal 42, slice 4.4)', async () => {
  const s = server('MOCK', undefined, undefined, [operationsModule(), automationModule()]);
  const send = sender(s, (name): Record<string, string> => ({
    'x-df-person': encodeURIComponent(name),
  }));
  const restart = await send('/v1/operations/commands/patch-install', 'Ben Tan', {
    input: { set: 'digest-1', restart: true },
  });
  const plain = await send('/v1/operations/commands/patch-install', 'Ben Tan', {
    input: { set: 'digest-1', restart: false },
  });
  const askedWindow = await send('/v1/automation/commands/fleet', 'Ben Tan', {
    input: { window: { start: 2, end: 4 } },
  });
  assert.equal(askedWindow.data.command?.state, 'asked');
  const decided = await send('/v1/automation/approvals/fleet', 'Mei Lin', {
    command: askedWindow.data.command!.id,
  });
  assert.equal(decided.data.command?.state, 'done');
  const rows = (
    (await (
      await s.call('/v1/operations/requests', { 'x-df-person': encodeURIComponent('Mei Lin') })
    ).json()) as { data: OperationRow[] }
  ).data;
  const rowOf = (answer: Answer) =>
    rows.find((row) => row.id === `patch-install.${answer.data.command!.id}`)!;
  assert.equal(rowOf(restart).restart, true);
  assert.deepEqual(rowOf(restart).window, { start: 2, end: 4 });
  assert.equal(rowOf(plain).restart, false);
  assert.deepEqual(rowOf(plain).window, { start: 2, end: 4 });
});
