// The fixed changes of Patching (docs/foundation/M5.md, slice 1). MOCK: the old card's sample does the work.
// LIVE: the one bridge route of the closed list, with the session of the person who decided; the bridge's words.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OperationRow, Patching } from '../../../contract/operations.ts';
import { sampleOps } from '../../../../app/src/sampleOps.ts';
import { fakeBridge, PAGE, person, post, server } from '../../test/app.ts';
import { operationsModule } from './index.ts';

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

  refuse = true;
  const again = await send('/v1/operations/commands/patch-install', 'Ben Tan', { input });
  const failed = await send('/v1/operations/approvals/patch-install', 'Mei Lin', {
    command: again.data.command!.id,
  });
  assert.equal(failed.data.command?.state, 'failed');
  assert.deepEqual(failed.data.command?.result, {
    error: 'The list of patches changed. Scan again, then approve.',
  });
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
});
