import { expect, test } from "@playwright/test";
import { server } from "./lab-names.ts";
import { dropUntilScannerReady } from "./helpers.ts";

// The failure path on real lab servers, on purpose: one fix fails on the first server.
// The page must show what changed, must not touch the second server, and the roll-back must work.
// Needs: lab/lab.sh up, then lab/lab.sh fault a '<pattern for DF_E2E_FAIL>', the bridge started
// with DF_APPROVER=test-agent, and the page.
//   DF_E2E_LAB=1 DF_E2E_FAILURE=1 npx playwright test e2e/failure.spec.ts
// DF_E2E_OK names a fix that works (default curl-minimal). DF_E2E_FAIL names the fix that was broken (default sudo).
// The working fix must come first in the list on the page, or nothing would change before the failure.
const file = process.env.DF_E2E_FILE ?? "../lab/scenarios/lab-advisory.csv";
const ok = process.env.DF_E2E_OK ?? "curl-minimal";
const fail = process.env.DF_E2E_FAIL ?? "sudo";
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_FAILURE, "Set DF_E2E_LAB=1 and DF_E2E_FAILURE=1 to run the failure path against the lab.");

test("lab: a fix fails half-way; partial state, second server untouched, roll-back", async ({ page }) => {
  test.setTimeout(45 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });

  await dropUntilScannerReady(page, file);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();

  // Two fixes: the one that works must run before the one that was broken, or nothing would change.
  const labels = await page.getByRole("checkbox", { name: /^Include / }).evaluateAll((all) => all.map((c) => c.getAttribute("aria-label") ?? ""));
  const at = (name: string) => labels.findIndex((l) => l.startsWith(`Include ${name} `));
  expect(at(ok), `"${ok}" must be listed before "${fail}": ${labels.join(" | ")}`).toBeGreaterThanOrEqual(0);
  expect(at(fail)).toBeGreaterThan(at(ok));
  await page.getByRole("button", { name: "None" }).click();
  for (const name of [ok, fail]) await page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) }).click();
  await page.screenshot({ path: `${shots}/f1-review.png`, fullPage: true });

  await page.getByRole("button", { name: /^Approve fix/ }).click();
  await expect(page.getByRole("heading", { name: "Stopped. Not everything was fixed" })).toBeVisible({ timeout: 20 * 60_000 });

  // The partial state: the first server has one confirmed change and one fix that did not complete.
  const state = page.getByTestId("partial-state");
  await expect(state).toContainText(new RegExp(`✅ ${ok}\\S* \\S+ → .*changed and checked\\.`));
  await expect(state).toContainText(new RegExp(`⚠️ ${fail}: `));
  await expect(state).toContainText(`${server("b")}: not touched.`);
  await page.screenshot({ path: `${shots}/f2-stopped-partial-state.png`, fullPage: true });

  // The roll-back: asked once, run once, read back.
  await page.getByTestId("roll-back").click();
  await page.getByRole("button", { name: "Yes, roll back" }).click();
  await expect(page.getByTestId("roll-back-result")).toContainText("Rolled back and checked", { timeout: 15 * 60_000 });
  await expect(state).toContainText(`↩️ ${ok}: rolled back to`);
  await expect(page.getByTestId("roll-back")).toHaveCount(0); // it cannot be asked twice
  await page.screenshot({ path: `${shots}/f3-rolled-back.png`, fullPage: true });

  await page.reload(); // from the log on disk
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("↩️ Roll-back approved").first()).toBeVisible();
  // The log line of the roll-back gets its result a few seconds later (the scanner is asked to look again first).
  // The Audit tab reads the log when it is opened, so open it again, as a person would.
  await expect(async () => {
    await page.getByRole("tab", { name: "Security" }).click();
    await page.getByRole("tab", { name: "Audit" }).click();
    await expect(page.getByText("Rolled back and checked on 1 server").first()).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 90_000 });
  await expect(page.getByText(/^Stopped\. 0 of 2 servers fixed/).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/f4-audit.png`, fullPage: true });
});
