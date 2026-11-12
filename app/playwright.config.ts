import { readFileSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { labFor } from "./src/core/labname.ts";

// Browser tests for the calm page. They expect the page on this lab's page port (DF_LAB_NAME, default worker1: 4400).
// DF_E2E_URL picks another one. The lab test also expects the bridge and running lab servers (see e2e/lab.spec.ts).
const lab = labFor(JSON.parse(readFileSync(new URL("../lab/labs.json", import.meta.url), "utf8")), process.env);
const baseURL = process.env.DF_E2E_URL ?? `http://127.0.0.1:${lab.page}`;
// A lab test chooses the lab on purpose, the way a person presses "Use the lab". The page never picks it by itself.
const labRun = Object.keys(process.env).some((k) => /^DF_E2E_(LAB|COSTS|CRITICAL|IMAGES|RULES|PATCHING|TRAIL|EARNED|LOOP|WAYS|SIGNIN)$/.test(k) && process.env[k]);
const storageState = labRun ? { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: "defense-factory.mode", value: "lab" }] }] } : undefined;
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: [["list"]],
  outputDir: process.env.DF_E2E_OUT ?? "../.e2e-results",
  // Uses the Google Chrome already on this Mac, so no browser download is needed.
  use: { channel: process.env.DF_E2E_CHANNEL ?? "chrome", baseURL, storageState, viewport: { width: 1000, height: 1100 }, screenshot: "only-on-failure" },
});
