import { defineConfig } from "@playwright/test";

// Browser tests for the calm page. They expect the page on 127.0.0.1:4400.
// The lab test also expects the bridge and running lab servers (see e2e/lab.spec.ts).
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: [["list"]],
  outputDir: process.env.DF_E2E_OUT ?? "../.e2e-results",
  // Uses the Google Chrome already on this Mac, so no browser download is needed.
  use: { channel: process.env.DF_E2E_CHANNEL ?? "chrome", baseURL: "http://127.0.0.1:4400", viewport: { width: 1000, height: 1100 }, screenshot: "only-on-failure" },
});
