// What the server is given at start: ports from the lab's row, and the bridge's address in LIVE only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from './config.ts';

const table = {
  default: 'worker1',
  maxStacks: 4,
  ttlHours: 3,
  labs: {
    worker1: { page: 4400, bridge: 4401, console: 4407, consoleServer: 4408 },
    fixer: { page: 4420, bridge: 4421, console: 4427, consoleServer: 4428 },
  },
};

test('the switch (M5 slice 7): the console page is on the lab’s page port; DF_PAGE_PORT moves it', () => {
  assert.deepEqual(readConfig({}, table).pagePort, 4400);
  assert.deepEqual(readConfig({ DF_LAB_NAME: 'fixer' }, table).pagePort, 4420);
  const own = readConfig(
    { DF_LAB_NAME: 'soak', DF_PAGE_PORT: '4450', DF_BRIDGE_PORT: '4451', DF_CONSOLE_SERVER_PORT: '4458' },
    table,
  );
  assert.deepEqual([own.pagePort, own.port], [4450, 4458]);
});

test('MOCK is the default, and a MOCK server is not given the bridge address', () => {
  const config = readConfig({}, table);
  assert.equal(config.mode, 'MOCK');
  assert.equal(config.port, 4408);
  assert.deepEqual(config.hosts, ['127.0.0.1:4408', 'localhost:4408']);
  assert.deepEqual(config.origins, ['http://127.0.0.1:4400', 'http://localhost:4400']);
  assert.deepEqual(config.auth, { mode: 'MOCK' });
  // Also when the environment names one: the text never reaches the configuration.
  const named = readConfig({ DF_BRIDGE_PORT: '4999', DF_CONSOLE_MODE: 'MOCK' }, table);
  assert.equal(JSON.stringify(named).includes('4999'), false);
  assert.equal(JSON.stringify(named).includes('4401'), false);
});

test('LIVE gets the bridge of the same lab row, on this Mac', () => {
  assert.deepEqual(readConfig({ DF_CONSOLE_MODE: 'LIVE' }, table).auth, {
    mode: 'LIVE',
    bridgeUrl: 'http://127.0.0.1:4401',
  });
  const fixer = readConfig({ DF_CONSOLE_MODE: 'LIVE', DF_LAB_NAME: 'fixer' }, table);
  assert.equal(fixer.port, 4428);
  assert.deepEqual(fixer.auth, { mode: 'LIVE', bridgeUrl: 'http://127.0.0.1:4421' });
  assert.deepEqual(fixer.origins, ['http://127.0.0.1:4420', 'http://localhost:4420']);
});

test('the ports can be set for a preview, and a bad value stops the start', () => {
  const preview = readConfig({ DF_CONSOLE_SERVER_PORT: '4498', DF_CONSOLE_PORT: '4497' }, table);
  assert.equal(preview.port, 4498);
  assert.deepEqual(preview.origins, ['http://127.0.0.1:4497', 'http://localhost:4497']);
  const bad: Record<string, string>[] = [
    { DF_CONSOLE_SERVER_PORT: '80' },
    { DF_CONSOLE_SERVER_PORT: 'abc' },
    { DF_CONSOLE_SERVER_PORT: '' },
    { DF_CONSOLE_SERVER_PORT: '4408.5' },
    { DF_CONSOLE_PORT: '70000' },
    { DF_CONSOLE_PORT: '4408' },
    { DF_LAB_NAME: 'nobody' },
    { DF_LAB_NAME: 'constructor' },
    { DF_CONSOLE_MODE: 'LIVE', DF_BRIDGE_PORT: '0' },
    { DF_CONSOLE_MODE: 'live' },
    // A port of the old page or bridge of this lab, or any port of another lab.
    { DF_CONSOLE_SERVER_PORT: '4400' },
    { DF_CONSOLE_PORT: '4401' },
    { DF_CONSOLE_PORT: '4402' },
    { DF_CONSOLE_SERVER_PORT: '4421' },
    { DF_CONSOLE_PORT: '4428' },
    // A lab that is not in the table has no console server port until it is set.
    { DF_LAB_NAME: 'soak', DF_PAGE_PORT: '4450', DF_BRIDGE_PORT: '4451' },
    { DF_LAB_NAME: 'soak', DF_PAGE_PORT: '4450', DF_BRIDGE_PORT: '4451', DF_CONSOLE_PORT: '4457' },
    // The console page takes the lab's page port; the server never does.
  ];
  for (const env of bad) assert.throws(() => readConfig(env, table), Error, JSON.stringify(env));
});

test('a MOCK preview can have one more name under .localhost, and nothing else', () => {
  const named = readConfig({ DF_CONSOLE_NAME: 'df.localhost' }, table);
  assert.deepEqual(named.hosts, ['127.0.0.1:4408', 'localhost:4408', 'df.localhost:4408']);
  assert.deepEqual(named.origins, [
    'http://127.0.0.1:4400',
    'http://localhost:4400',
    'http://df.localhost:4400',
  ]);
  const bad: Record<string, string>[] = [
    // Never in LIVE.
    { DF_CONSOLE_NAME: 'df.localhost', DF_CONSOLE_MODE: 'LIVE' },
    // Only a name that a browser sends to this Mac, with no port, no path and no second name.
    { DF_CONSOLE_NAME: '' },
    { DF_CONSOLE_NAME: 'df.example.com' },
    { DF_CONSOLE_NAME: 'localhost' },
    { DF_CONSOLE_NAME: 'df.localhost.example.com' },
    { DF_CONSOLE_NAME: 'a.df.localhost' },
    { DF_CONSOLE_NAME: 'df.localhost:80' },
    { DF_CONSOLE_NAME: 'DF.localhost' },
    { DF_CONSOLE_NAME: 'df.localhost,evil.example' },
    { DF_CONSOLE_NAME: '*.localhost' },
  ];
  for (const env of bad) assert.throws(() => readConfig(env, table), Error, JSON.stringify(env));
});

test('a lab that is not in the table works with all four ports set', () => {
  const env = { DF_LAB_NAME: 'soak', DF_PAGE_PORT: '4450', DF_BRIDGE_PORT: '4451', DF_CONSOLE_MODE: 'LIVE' };
  const soak = readConfig({ ...env, DF_CONSOLE_PORT: '4457', DF_CONSOLE_SERVER_PORT: '4458' }, table);
  assert.equal(soak.port, 4458);
  assert.deepEqual(soak.auth, { mode: 'LIVE', bridgeUrl: 'http://127.0.0.1:4451' });
});

test('the real lab table gives every lab its own console server port', () => {
  const labs = ['worker1', 'validator', 'fixer', 'main'];
  const ports = labs.map((lab) => readConfig({ DF_LAB_NAME: lab }).port);
  assert.equal(new Set(ports).size, labs.length);
});
