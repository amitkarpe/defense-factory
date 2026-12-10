// The first walk of a new person (Goal AC): its own server with the fresh sample, because the walk installs the sample's
// patches and the sample has no reset.
import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

export default defineConfig({
  ...base,
  testDir: 'e2e/walk',
  testIgnore: [],
  outputDir: `${base.outputDir}-walk`,
});
