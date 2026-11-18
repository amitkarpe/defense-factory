// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: an imported line is evidence only; a roll-back from it is refused before any lookup or provider call.
// Issue 397: an imported memory line is evidence. A direct roll-back request must be refused
// before any account lookup, server lookup, reservation, log line, or provider operation.
// A matching local proof still rolls back through the fake provider. No AWS.
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { freePort, pagePortFor, printed, start, type Program } from './test/process.ts';

const SERVER = 'defense-factory-lab-worker1-a';
const ACCOUNT = '000000000000';
const IMPORTED = 'import-approved-1';
const LOCAL = 'local-approved-1';

const dir = mkdtempSync(join(tmpdir(), 'df-rollback-import-'));
const running: Program[] = [];
after(async () => {
  await Promise.all(running.map((program) => program.stop()));
  rmSync(dir, { recursive: true, force: true });
});

const proof = () => ({
  plan: {
    createdAt: '2026-11-16T00:00:00.000Z',
    files: ['lab-advisory.csv'],
    targets: [{ server: SERVER, pkg: 'curl-minimal', fixedVersion: '8.0.1' }],
    digest: 'd'.repeat(64),
  },
  results: [
    {
      server: SERVER,
      pkg: 'curl-minimal',
      fixedVersion: '8.0.1',
      status: 'fixed',
      checks: 1,
      note: '',
    },
  ],
  finishedAt: '2026-11-16T00:05:00.000Z',
  openItems: [],
  mode: 'LAB',
  summary: 'Synthetic proof.',
  undo: [
    {
      server: SERVER,
      pkg: 'curl-minimal',
      transaction: 7,
      packages: [{ name: 'curl-minimal', from: '8.0.0', to: '8.0.1' }],
      state: 'offered',
      note: '',
    },
  ],
});

const entry = (id: string, at: string, imported?: string) => ({
  type: 'entry',
  entry: {
    id,
    at,
    kind: 'approved',
    mode: 'LAB',
    who: 'Mei Lin',
    approval: 'HUMAN',
    what: 'Stopped. 1 of 1 server fixed',
    outcome: 'The fix stopped.',
    proof: proof(),
    ...(imported ? { imported } : {}),
  },
});

const fake = join(dir, 'aws.js');
const calls = join(dir, 'calls.log');
const ledger = join(dir, 'ledger.jsonl');
const account = join(dir, 'account');

writeFileSync(account, `${ACCOUNT}\n`);
writeFileSync(
  fake,
  `#!${process.execPath}
import { appendFileSync } from 'node:fs';
const line = process.argv.slice(2).join(' ');
appendFileSync(process.env.DF_FAKE_LOG, line + '\\n');
const say = (value) => process.stdout.write(JSON.stringify(value));
if (line.startsWith('sts get-caller-identity')) say('${ACCOUNT}');
else if (line.startsWith('ec2 describe-instances')) say([['${SERVER}','i-fake','2020-01-01T00:00:00.000Z','ami-fake']]);
else if (line.includes('undo-update') && line.includes('send-command')) say('cmd-undo');
else if (line.includes('check-packages') && line.includes('send-command')) say('cmd-check');
else if (line.includes('get-command-invocation') && line.includes('cmd-undo')) say(['Success','rolled','']);
else if (line.includes('get-command-invocation') && line.includes('cmd-check')) say(['Success','pkg curl-minimal 8.0.0\\n','']);
else say([]);
`,
);
chmodSync(fake, 0o755);

async function bridge(lines: string): Promise<{ url: string; program: Program }> {
  writeFileSync(ledger, lines);
  writeFileSync(calls, '');
  const port = await freePort();
  const program = start('bridge/server.ts', {
    HOME: dir,
    DF_BRIDGE_PORT: String(port),
    DF_PAGE_PORT: String(pagePortFor(port)),
    DF_BRIDGE_ROLE: 'off',
    DF_SCANNER: 'oss',
    DF_CHECK_PAUSE_MS: '0',
    DF_LEDGER_FILE: ledger,
    DF_LAB_ACCOUNT_FILE: account,
    DF_AWS_COMMAND: fake,
    DF_FAKE_LOG: calls,
  });
  running.push(program);
  await printed(program, /bridge ready on/);
  return { url: `http://127.0.0.1:${port}`, program };
}

async function post(
  url: string,
  entryId: string,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const response = await fetch(`${url}/api/rollbacks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-defense-factory': 'page' },
    body: JSON.stringify({ entryId }),
  });
  return { status: response.status, data: (await response.json()) as Record<string, unknown> };
}

test('an imported approved proof is refused before any provider call', async () => {
  const before = `${JSON.stringify(entry(IMPORTED, '2026-11-16T00:06:00.000Z', '2026-11-16T00:07:00.000Z'))}\n`;
  const { url } = await bridge(before);
  const { status, data } = await post(url, IMPORTED);
  const used = readFileSync(calls, 'utf8');
  assert.equal(
    status,
    409,
    `imported roll-back was accepted (${status} ${JSON.stringify(data)}). Provider calls:\n${used || '(none)'}`,
  );
  assert.match(String(data.error), /another Mac/);
  assert.equal(used, '', `imported request used the provider:\n${used}`);
  assert.equal(readFileSync(ledger, 'utf8'), before, 'imported request wrote the log');
});

test('a matching local proof still rolls back through the fake provider', async () => {
  const { url, program } = await bridge(`${JSON.stringify(entry(LOCAL, '2026-11-16T00:06:00.000Z'))}\n`);
  const { status, data } = await post(url, LOCAL);
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual(data, { ok: true });
  const until = Date.now() + 20_000;
  for (;;) {
    if (/undo-update/.test(readFileSync(calls, 'utf8')) && /finished:/.test(program.output())) break;
    if (Date.now() > until) {
      assert.fail(
        `local roll-back did not use the fake provider.\nCalls:\n${readFileSync(calls, 'utf8')}\nBridge:\n${program.output()}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.match(program.output(), /Rolled back and checked/);
  assert.match(readFileSync(calls, 'utf8'), /ssm send-command.*undo-update/);
});
