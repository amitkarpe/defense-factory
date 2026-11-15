// The console's real-lab tests (Goal 41, M2). lab/e2e.sh starts the bridge, a fake Cognito, the console server in
// LIVE and the console page on the lab's page port, then runs one spec of e2e/lab/ at a time. No webServer here: this
// config never starts a server and never runs in ./ci.sh. Each spec is skipped unless DF_E2E_LAB=1.
import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

const page = process.env.DF_CONSOLE_PORT;
// A real run needs the lab's page port. `--list` only names the specs, so it needs no page and no port.
if (process.env.DF_E2E_LAB && !page && !process.argv.includes('--list'))
  throw new Error('Set DF_CONSOLE_PORT to the lab page port (lab/e2e.sh does).');

export default defineConfig({
  ...base,
  testDir: 'e2e/lab',
  testIgnore: [],
  globalTeardown: undefined,
  timeout: 45 * 60_000,
  // The lab answers slowly (the bridge applies an approval after the click): a check waits 30 s, not the default 5 s.
  expect: { timeout: 30_000 },
  outputDir: process.env.DF_E2E_OUT ?? '../../.e2e-results/console-lab',
  use: { ...base.use, baseURL: `http://127.0.0.1:${page ?? '4400'}` },
  webServer: undefined,
});
