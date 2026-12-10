// The browser tests of the console page (docs/foundation/M1.md, G1 to G13). They build the demonstration page
// (a production build with the test module), and start it with the test console server in MOCK. No AWS, no lab,
// and nothing on the ports of the old page or bridge.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The ports of the CI lane: the page port + 7 and + 8, as in lab/labs.json. ./ci.sh sets both.
const page = process.env.DF_CONSOLE_PORT ?? '4477';
const server = process.env.DF_CONSOLE_SERVER_PORT ?? '4478';
// A new database for every run, outside the checkout. The worker processes get the same folder.
if (!process.env.DF_CONSOLE_DIR) {
  process.env.DF_CONSOLE_DIR = mkdtempSync(join(tmpdir(), 'df-console-e2e-'));
  process.env.DF_CONSOLE_E2E_TEMP = process.env.DF_CONSOLE_DIR;
}
const env = {
  DF_CONSOLE_MODE: 'MOCK',
  DF_CONSOLE_PORT: page,
  DF_CONSOLE_SERVER_PORT: server,
  DF_CONSOLE_DIR: process.env.DF_CONSOLE_DIR,
  DF_CONSOLE_DEMO: '1',
  // A lab preflight names its own build folder (vite.config.ts). Unset, the CI lane keeps dist/demo.
  ...(process.env.DF_CONSOLE_OUT ? { DF_CONSOLE_OUT: process.env.DF_CONSOLE_OUT } : {}),
};

export default defineConfig({
  testDir: 'e2e',
  // Pilot mode has its own server, on a person's inventory: playwright.pilot.config.ts.
  testIgnore: ['pilot/**', 'walk/**'],
  workers: 1,
  timeout: 90_000,
  reporter: [['list']],
  outputDir: process.env.DF_E2E_OUT ?? '../../.e2e-results/console',
  globalTeardown: './e2e/teardown.ts',
  use: {
    // The Google Chrome already on this Mac, so no browser download is needed.
    channel: process.env.DF_E2E_CHANNEL ?? 'chrome',
    baseURL: `http://127.0.0.1:${page}`,
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node ../server/test/server.ts',
      url: `http://127.0.0.1:${server}/v1/meta`,
      env,
      reuseExistingServer: false,
    },
    {
      command: 'npx vite build && npx vite preview',
      url: `http://127.0.0.1:${page}/`,
      env,
      reuseExistingServer: false,
    },
  ],
});
