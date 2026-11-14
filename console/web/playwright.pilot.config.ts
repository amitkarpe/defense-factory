// Pilot mode on the console (Goal 41, milestone 1): the same page and server as playwright.config.ts, with the
// example inventory (lab/pilot) copied into a new folder, and the caches of the second sources there too, so the
// tests never read this Mac's own caches. The tests rewrite the inventory file; the server reads it at each request.
import { copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

if (!process.env.DF_PILOT_DIR) {
  process.env.DF_PILOT_DIR = mkdtempSync(join(tmpdir(), 'df-console-e2e-pilot-'));
  copyFileSync(
    '../../lab/pilot/pilot-inventory.example.json',
    join(process.env.DF_PILOT_DIR, 'inventory.json'),
  );
}
const dir = process.env.DF_PILOT_DIR;
const pilot = {
  DF_PILOT_INVENTORY: join(dir, 'inventory.json'),
  DF_ALAS_FILE: join(dir, 'updateinfo.xml.gz'),
  DF_OSV_DIR: join(dir, 'osv'),
};
const servers = Array.isArray(base.webServer) ? base.webServer : [];

export default defineConfig({
  ...base,
  testDir: 'e2e/pilot',
  testIgnore: [],
  outputDir: `${base.outputDir}-pilot`,
  webServer: servers.map((s) => ({ ...s, env: { ...s.env, ...pilot } })),
});
