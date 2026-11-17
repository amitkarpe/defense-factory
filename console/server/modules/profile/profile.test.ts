// The Profile (Goal 42, M5 slice 5.1; FUTURE row 65): a person's own e-mail, how they signed in, and their own
// actions. It is the same Audit source the Audit page reads, filtered by the same namesOn rule (#385).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import type { Profile } from '../../../contract/profile.ts';
import { namesOn } from '../../../../app/src/core/transfer.ts';
import { fakeBridge, PAGE, server } from '../../test/app.ts';
import { tempFolder } from '../../test/store.ts';
import { logSource } from '../audit/api.ts';
import { auditModule } from '../audit/index.ts';
import { ownActions, profileModule } from './index.ts';

const at = (n: number) => new Date(Date.UTC(2026, 10, 17, 1, n)).toISOString();
const line = (n: number, more: Record<string, unknown>) =>
  JSON.stringify({
    type: 'entry',
    entry: {
      id: `profile-${n}`,
      at: at(n),
      kind: 'replied',
      mode: 'LAB',
      who: 'Asha Rao (Ops engineer), signed in',
      what: 'Reply sent for a notice',
      outcome: 'A person sent the reply.',
      ...more,
    },
  });

test('MOCK: each sample person sees their own e-mail, method and actions; a reader sees none', async () => {
  const s = server('MOCK', undefined, undefined, [profileModule()]);
  const ask = (person?: string) =>
    s.call('/v1/profile/me', person ? { 'x-df-person': encodeURIComponent(person) } : {});

  // A signed-out reader is refused, and gets no profile at all.
  const reader = await ask();
  assert.equal(reader.status, 401);
  assert.match(((await reader.json()) as { error: string }).error, /sign in/i);

  const entries = logSource('MOCK').entries(s.store.read);
  const ben = entries.filter((entry) => namesOn(entry).includes('Ben Tan'));
  const mei = entries.find(
    (entry) => namesOn(entry).includes('Mei Lin') && !namesOn(entry).includes('Ben Tan'),
  );
  assert.ok(ben.length > 0, 'the sample log has a line of Ben Tan');
  assert.ok(mei, 'the sample log has a line that is only Mei Lin’s');

  const benProfile = (await (await ask('Ben Tan')).json()) as Profile;
  assert.equal(benProfile.name, 'Ben Tan');
  assert.equal(benProfile.role, 'Ops engineer');
  assert.equal(benProfile.email, 'ben.tan@example.test');
  assert.equal(benProfile.method, 'password');
  // The lines of the Audit source, newest first, as the same namesOn rule finds them.
  assert.deepEqual(
    benProfile.actions.map((action) => action.id),
    ben.slice(0, 5).map((entry) => entry.id),
  );
  assert.ok(!benProfile.actions.some((action) => action.id === mei.id), 'nothing of another person');

  // A person with no e-mail on file: the page says so, not a blank.
  const meiProfile = (await (await ask('Mei Lin')).json()) as Profile;
  assert.equal(meiProfile.name, 'Mei Lin');
  assert.equal(meiProfile.role, 'Manager');
  assert.equal(meiProfile.email, null);
  assert.equal(meiProfile.method, 'password');

  const devProfile = (await (await ask('Dev Kumar')).json()) as Profile;
  assert.equal(devProfile.name, 'Dev Kumar');
  assert.equal(devProfile.email, 'dev.kumar@example.test');
  assert.ok(devProfile.actions.every((action) => action.id !== ben[0].id));
});

test('LIVE: the bridge’s e-mail and method, and the lines of the person’s own actions only', async () => {
  const file = join(tempFolder(), 'ledger.jsonl');
  writeFileSync(
    file,
    [
      line(1, {}),
      line(2, {
        who: 'Mei Lin (Manager), signed in',
        what: 'Fix started',
        kind: 'approved',
      }),
    ].join('\n'),
  );
  const env = { DF_LEDGER_FILE: file, DF_PEOPLE_FILE: join(tempFolder(), 'none.json') };
  const fb = fakeBridge(() =>
    Response.json({
      name: 'Asha Rao',
      role: 'ops',
      email: 'asha.rao@example.test',
      method: 'passkey',
      since: '2026-11-17T00:30:00.000Z',
    }),
  );
  const s = server('LIVE', fb.ask, undefined, [auditModule(env), profileModule()]);
  const answer = await s.call('/v1/profile/me', { ...PAGE, 'x-df-session': 'asha-token' });
  assert.equal(answer.status, 200);
  const profile = (await answer.json()) as Profile;
  assert.deepEqual(
    [profile.name, profile.role, profile.email, profile.method, profile.since],
    ['Asha Rao', 'Ops engineer', 'asha.rao@example.test', 'passkey', '2026-11-17T00:30:00.000Z'],
  );
  assert.deepEqual(
    profile.actions.map((action) => action.what),
    ['Reply sent for a notice'],
  );
  assert.doesNotMatch(JSON.stringify(profile), /Mei Lin/);
});

test('LIVE: an e-mail that the bridge does not have is no e-mail, not a blank', async () => {
  const fb = fakeBridge(() =>
    Response.json({ name: 'Mei Lin', role: 'manager', email: null, method: 'password' }),
  );
  const env = { DF_LEDGER_FILE: join(tempFolder(), 'empty.jsonl') };
  const s = server('LIVE', fb.ask, undefined, [auditModule(env), profileModule()]);
  const answer = await s.call('/v1/profile/me', { ...PAGE, 'x-df-session': 'mei-token' });
  assert.equal(answer.status, 200);
  const profile = (await answer.json()) as Profile;
  assert.equal(profile.email, null);
  assert.equal(profile.method, 'password');
  assert.equal(profile.since, '');
});

test('a line kept under an old role is still this person', () => {
  const line = (id: string, who: string): LedgerEntry => ({
    id,
    at: at(1),
    kind: 'replied',
    mode: 'LAB',
    who,
    what: id,
    outcome: 'Done.',
  });
  const actions = ownActions(
    [
      line('old-role', 'Asha Rao (Ops engineer), signed in'),
      line('test-as', 'TEST approval by agent, as Asha Rao (Ops engineer)'),
      line('bare', 'Asha Rao'),
      line('other', 'Mei Lin (Manager), signed in'),
      line('longer', 'Asha Rao Extra (Ops engineer), signed in'),
    ],
    { name: 'Asha Rao', role: 'manager' },
  );
  assert.deepEqual(
    actions.map((action) => action.id),
    ['old-role', 'test-as', 'bare'],
  );
});
