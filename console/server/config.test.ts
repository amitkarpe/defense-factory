// Safety rule (docs/TESTING.md): Host allow-list: a MOCK preview may add one name under .localhost and nothing else.
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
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

test('the console can have one more name under .localhost (MOCK or LIVE), and nothing else', () => {
  const named = readConfig({ DF_CONSOLE_NAME: 'df.localhost' }, table);
  assert.deepEqual(named.hosts, ['127.0.0.1:4408', 'localhost:4408', 'df.localhost:4408']);
  assert.deepEqual(named.origins, [
    'http://127.0.0.1:4400',
    'http://localhost:4400',
    'http://df.localhost:4400',
    'http://df.localhost',
  ]);
  const live = readConfig({ DF_CONSOLE_NAME: 'live.df.localhost', DF_CONSOLE_MODE: 'LIVE' }, table);
  assert.equal(live.mode, 'LIVE');
  assert.ok(live.origins.includes('http://live.df.localhost'));
  assert.ok(live.hosts.includes('live.df.localhost:4408'));
  const bad: Record<string, string>[] = [
    // Only a name that a browser sends to this Mac, with no port, no path and no second name.
    { DF_CONSOLE_NAME: '' },
    { DF_CONSOLE_NAME: 'df.example.com' },
    { DF_CONSOLE_NAME: 'localhost' },
    { DF_CONSOLE_NAME: 'df.localhost.example.com' },
    { DF_CONSOLE_NAME: 'df.localhost:80' },
    { DF_CONSOLE_NAME: 'DF.localhost' },
    { DF_CONSOLE_NAME: 'df.localhost,evil.example' },
    { DF_CONSOLE_NAME: '*.localhost' },
    { DF_CONSOLE_NAME: '.localhost' },
    { DF_CONSOLE_NAME: 'a..localhost' },
  ];
  for (const env of bad) assert.throws(() => readConfig(env, table), Error, JSON.stringify(env));
});
