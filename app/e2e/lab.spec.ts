import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// The whole loop on real lab servers. It changes packages on them, so it runs only when asked:
//   DF_E2E_LAB=1 npx playwright test e2e/lab.spec.ts
// Needs: lab/lab.sh up, the bridge started with DF_APPROVER=test-agent, and the page.
// DF_E2E_FILE picks the advisory file (default: the lab example).
// DF_E2E_GROUPS limits the ticked groups, as a comma-separated list of package names.
// DF_E2E_EXPECT names the groups that must be offered and ticked, as a comma-separated list.
// DF_E2E_AGENT=1 also expects the AI agent's summary on the proof (needs lab/agent.sh up).
const file = process.env.DF_E2E_FILE ?? "../lab/scenarios/lab-advisory.csv";
const only = (process.env.DF_E2E_GROUPS ?? "").split(",").filter(Boolean);
const expected = (process.env.DF_E2E_EXPECT ?? "").split(",").filter(Boolean);
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB, "Set DF_E2E_LAB=1 to run against the lab.");

test("lab: drop, approve, real fix, re-check, proof, audit", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  // 1. Real servers on the page, and the approval is marked as a test.
  await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  await expect(page.getByTestId("lab-servers")).toContainText("open findings");
  await page.screenshot({ path: `${shots}/1-lab-servers.png` });

  // 2. Real match. Restart fixes are apart and not ticked.
  const drop = () => page.locator("#advisory-files").setInputFiles({ name: file.split("/").pop()!, mimeType: "text/plain", buffer: readFileSync(file) });
  const review = page.getByRole("heading", { name: /need(s)? a fix|Nothing to fix automatically/ });
  await drop();
  await expect(review).toBeVisible({ timeout: 120_000 });
  // On a new server the scanner needs a few minutes. The page says so instead of calling the server safe.
  // Do what a person would do: wait and drop the file again.
  for (let i = 0; i < 30 && (await page.getByTestId("scanner-behind").count()); i++) {
    if (i === 0) await page.screenshot({ path: `${shots}/2a-scanner-not-finished.png`, fullPage: true });
    await page.waitForTimeout(45_000);
    await page.getByRole("button", { name: "Other files" }).click();
    await drop();
    await expect(review).toBeVisible({ timeout: 120_000 });
  }
  await expect(page.getByTestId("scanner-behind")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  for (const name of expected) await expect(page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) })).toBeChecked();
  // 5. A free-text notice is read by the AI agent first. It only reads; the same checks follow.
  if (/\.(txt|eml|md)$/.test(file)) await expect(page.getByTestId("agent-note")).toContainText("The AI agent read");
  const kernel = page.getByRole("checkbox", { name: /Include kernel/ });
  if (await kernel.count()) await expect(kernel).not.toBeChecked();
  if (only.length) {
    await page.getByRole("button", { name: "None" }).click();
    for (const name of only) await page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) }).click();
  }
  await page.screenshot({ path: `${shots}/2-review.png`, fullPage: true });

  // 3. Approve once. The fix runs through Systems Manager; the version is read back.
  await page.getByRole("button", { name: /^Approve fix/ }).click();
  await expect(page.getByRole("heading", { name: "Fixing…" })).toBeVisible();
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${shots}/3-running.png`, fullPage: true });
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 35 * 60_000 });
  await page.screenshot({ path: `${shots}/4-done.png`, fullPage: true });

  // 4. Proof and audit, from the log on disk.
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
  await expect(page.getByText("Test approval by agent. Not a human approval.")).toBeVisible();
  await expect(page.getByText("2 of 2 servers fixed and checked again.")).toBeVisible();
  await expect(page.getByText("AWS Systems Manager, fixed command")).toBeVisible();
  if (process.env.DF_E2E_AGENT) await expect(page.getByText(/^🤖 /)).toBeVisible(); // the agent's two-sentence summary
  await page.screenshot({ path: `${shots}/5-proof.png`, fullPage: true });
  await page.getByRole("button", { name: "← Back" }).click();

  await page.reload(); // the log must survive a reload: it is on disk, not in the page
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("2 of 2 servers fixed and checked").first()).toBeVisible();
  await expect(page.getByText("Test approval by agent. Not a human approval.").first()).toBeVisible();
  await page.screenshot({ path: `${shots}/6-audit.png`, fullPage: true });
});
