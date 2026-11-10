import { expect, test } from "@playwright/test";
import { dropUntilScannerReady, savePdf } from "./helpers.ts";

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
  await dropUntilScannerReady(page, file, `${shots}/2a-scanner-not-finished.png`);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  for (const name of expected) await expect(page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) })).toBeChecked();
  // 5. A free-text notice is read by the AI agent first. It only reads; the same checks follow.
  if (/\.(txt|eml|md|pdf)$/.test(file)) await expect(page.getByTestId("agent-note")).toContainText("The AI agent read");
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

  // 4b. The reply for the team that sent the notice: what was done, with the proof one click away.
  // DF_E2E_REPLY_CLOSED=1 also expects that every row of the notice is closed (true when all its fixes were approved).
  await page.getByTestId("reply-links").getByRole("button").first().click();
  await expect(page.getByRole("heading", { name: "Reply to a security notice" })).toBeVisible();
  const fixed = page.getByTestId("reply-fix").filter({ hasText: "Fixed on 2 servers" });
  await expect(fixed.first()).toContainText("the version was read back");
  if (process.env.DF_E2E_REPLY_CLOSED) {
    await expect(fixed).toHaveCount(expected.length);
    await expect(page.getByTestId("reply-status")).toContainText("Closed");
  }
  await page.screenshot({ path: `${shots}/5b-reply.png`, fullPage: true });
  await savePdf(page, `${shots}/reply-fix.pdf`);
  await fixed.first().getByRole("button", { name: "Open proof" }).click();
  await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("button", { name: "← Back" }).click();

  await page.reload(); // the log must survive a reload: it is on disk, not in the page
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("2 of 2 servers fixed and checked").first()).toBeVisible();
  await expect(page.getByText("Test approval by agent. Not a human approval.").first()).toBeVisible();
  await page.screenshot({ path: `${shots}/6-audit.png`, fullPage: true });
});
