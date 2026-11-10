import { expect, test } from "@playwright/test";
import { drop } from "./helpers.ts";

// Memory, on the page: the same advisory dropped again after the fix starts no new task.
// Runs after e2e/lab.spec.ts, against the same lab servers. It reads only.
//   DF_E2E_LAB=1 DF_E2E_MEMORY=1 npx playwright test e2e/memory.spec.ts
// DF_E2E_EXPECT names the fixes that must be shown as handled (comma-separated package names).
// DF_E2E_ALL_HANDLED=1 also expects that nothing new is offered and that the log has one "already handled" line.
const file = process.env.DF_E2E_FILE ?? "../lab/scenarios/lab-advisory.csv";
const expected = (process.env.DF_E2E_EXPECT ?? "sudo").split(",").filter(Boolean);
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_MEMORY, "Set DF_E2E_LAB=1 and DF_E2E_MEMORY=1 to run against the lab.");

test("lab: the same advisory again is shown as handled, with date and proof, and starts no new task", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  const count = async (text: string) => {
    await page.getByRole("tab", { name: "Audit" }).click();
    await expect(page.getByRole("heading", { name: "Who approved what" })).toBeVisible();
    await page.waitForTimeout(1500); // the log is read from disk
    const n = await page.getByText(text, { exact: true }).count();
    await page.getByRole("tab", { name: "Security" }).click();
    return n;
  };
  await page.goto("/");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  const approvedBefore = await count("✅ Approved");
  const handledBefore = await count("♻️ Already handled");

  await drop(page, file);
  const card = page.getByTestId("handled");
  await expect(card).toBeVisible({ timeout: 120_000 });
  for (const name of expected) await expect(card).toContainText(new RegExp(`${name} \\(.+\\) on 2 servers: handled on `));
  for (const name of expected) await expect(page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) })).toHaveCount(0); // no new task
  if (process.env.DF_E2E_ALL_HANDLED) {
    await expect(page.getByRole("heading", { name: "Already handled. Nothing new to do" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0);
  }
  await page.screenshot({ path: `${shots}/8-already-handled.png`, fullPage: true });

  // The proof of the earlier fix is one click away.
  await card.getByRole("button", { name: "Open proof" }).first().click();
  await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
  await page.getByRole("button", { name: "← Back" }).click();

  // The reply for the same notice sent again: handled before, closed, with the earlier proof.
  if (process.env.DF_E2E_ALL_HANDLED) {
    await page.getByTestId("reply-links").getByRole("button").first().click();
    await expect(page.getByTestId("reply-status")).toContainText("Closed");
    await expect(page.getByTestId("reply-handled")).toHaveCount(expected.length);
    await expect(page.getByTestId("reply-handled").first()).toContainText("Fixed before, by an earlier approved fix");
    await page.screenshot({ path: `${shots}/8b-reply-handled.png`, fullPage: true });
    await page.getByRole("button", { name: "← Back" }).click();
  }

  // One task, one "already handled" record.
  expect(await count("✅ Approved")).toBe(approvedBefore);
  if (process.env.DF_E2E_ALL_HANDLED) expect(await count("♻️ Already handled")).toBe(handledBefore + 1);
  await page.getByRole("tab", { name: "Audit" }).click();
  await page.screenshot({ path: `${shots}/9-audit-handled.png`, fullPage: true });
});
