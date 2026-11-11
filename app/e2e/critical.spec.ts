import { expect, test } from "@playwright/test";
import { commandsSent, dropUntilScannerReady, savePdf } from "./helpers.ts";

// The critical path in the lab (Goal 8). Runs only when asked: DF_E2E_CRITICAL=1, with lab servers, the bridge started with
// DF_APPROVER=test-agent, and a people list (DF_PEOPLE_FILE; the sample list is lab/scenarios/people.json).
// The notice has one item that it rates critical (rsync) and one that is on the CISA list of flaws that attackers use (the kernel).
// Both approvals are TEST approvals by an agent, under sample names.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const file = "../lab/scenarios/critical-notice.csv";
const post = { "x-defense-factory": "page", "content-type": "application/json" };

test.skip(!process.env.DF_E2E_CRITICAL, "lab only: set DF_E2E_CRITICAL=1");

test("lab: a critical notice. Two approvals by name, the 72-hour and 7-day clock, the fix, the proof, the audit", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  // 1. The people list is on: the page shows who you are. The first ops engineer is picked already.
  await expect(page.getByTestId("person")).toHaveValue("Sample Ops One", { timeout: 60_000 });

  // 2. The notice: both fixes are marked critical, each with its reason. The restart fix is not ticked.
  await dropUntilScannerReady(page, file);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  await expect(page.getByTestId("critical-rsync")).toBeVisible();
  await expect(page.getByTestId("critical-why-rsync")).toContainText("CVE-2026-70458 is rated critical.");
  await expect(page.getByTestId("critical-why-rsync")).toContainText("two approvals");
  await expect(page.getByTestId("critical-why-kernel")).toContainText("CVE-2025-38352 is on the CISA list of flaws that attackers use");
  await expect(page.getByRole("checkbox", { name: /Include rsync / })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Include kernel / })).not.toBeChecked();
  await page.screenshot({ path: `${shots}/k1-critical-review.png`, fullPage: true });

  // 3. The first approval starts nothing. The fix waits for a manager.
  const before = await commandsSent(page);
  await expect(page.getByRole("button", { name: /^Approve fix/ })).toContainText("first of two approvals");
  await page.getByRole("button", { name: /^Approve fix/ }).click();
  const second = page.getByTestId("second-approval");
  await expect(second.getByRole("heading", { name: "⏳ Waits for the management approval" })).toBeVisible({ timeout: 60_000 });
  await expect(second.getByTestId("second-first")).toContainText("Sample Ops One (Ops engineer)");
  await expect(second.getByTestId("second-why")).toContainText("rsync: CVE-2026-70458 is rated critical.");
  expect(await commandsSent(page)).toBe(before);
  // The clock of this notice runs: 72 hours for the reply, 7 days for the fix.
  const clock = second.locator('[data-testid="clock"][data-file="critical-notice.csv"]').first();
  await expect(clock.getByTestId("clock-reply")).toHaveAttribute("data-state", "running");
  await expect(clock.getByTestId("clock-reply")).toContainText(/2 days 23 hours left/);
  await expect(clock.getByTestId("clock-fix")).toContainText(/6 days 23 hours left/);
  await page.screenshot({ path: `${shots}/k2-waits-for-manager.png`, fullPage: true });

  // 4. The second approval cannot come from the first approver, and not from another ops engineer. Asked of the bridge itself.
  const pendingId = await second.getAttribute("data-pending");
  for (const [name, words] of [["Sample Ops One", /manager/], ["Sample Ops Two", /manager/], ["Nobody", /people list|name/]] as const) {
    const r = await page.request.post("/api/runs/second", { headers: { ...post, "x-df-person": encodeURIComponent(name) }, data: { pendingId } });
    expect(r.status()).toBeGreaterThanOrEqual(400);
    expect(((await r.json()) as { error: string }).error).toMatch(words);
  }
  expect(await commandsSent(page)).toBe(before);

  // 5. The manager picks their name and approves. Only now the fix runs.
  await expect(second.getByTestId("second-person")).toHaveValue("Sample Manager");
  await second.getByTestId("second-approve").click();
  await expect(page.getByRole("heading", { name: "Fixing…" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 20 * 60_000 });
  expect(await commandsSent(page)).toBeGreaterThan(before);
  await page.screenshot({ path: `${shots}/k3-fixed.png`, fullPage: true });

  // 6. The proof names both people, and says why the fix was critical.
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
  await expect(page.getByTestId("proof-approver")).toContainText("Sample Ops One (Ops engineer)");
  await expect(page.getByTestId("proof-second")).toContainText("Sample Manager (Manager)");
  await expect(page.getByTestId("proof-critical")).toContainText("rsync: CVE-2026-70458 is rated critical.");
  await expect(page.getByTestId("proof-critical")).toContainText("The limit is 7 days.");
  await expect(page.getByText("Test approval by agent. Not a human approval.")).toBeVisible();
  await expect(page.getByText("2 of 2 servers fixed and checked again.")).toBeVisible();
  await page.screenshot({ path: `${shots}/k4-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/critical-proof.pdf`);
  await page.getByRole("button", { name: "← Back" }).click();

  // 7. The reply page shows the clock. The kernel fix was not approved, so the notice is still open and the 7-day clock runs on.
  await page.getByTestId("reply-links").getByRole("button").first().click();
  const reply = page.getByTestId("reply");
  await expect(reply.getByTestId("reply-status")).toContainText("Open");
  await expect(reply.getByTestId("reply-clock-reply")).toHaveAttribute("data-state", "running");
  await expect(reply.getByTestId("reply-clock-fix")).toHaveAttribute("data-state", "running");
  // A person sent the reply: one click stops the 72-hour clock. The tool sends nothing.
  await reply.getByTestId("reply-sent").click();
  await expect(reply.getByTestId("reply-clock-reply")).toHaveAttribute("data-state", "met", { timeout: 30_000 });
  await expect(reply.getByTestId("reply-sent")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/k5-reply-clock.png`, fullPage: true });
  await page.getByRole("button", { name: "← Back" }).click();

  // 8. Audit: every line has a name; the fix line names approver, manager, doer and reviewer.
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("☝️ First approval. Waits for a manager").first()).toBeVisible();
  await expect(page.getByText("📨 Reply sent").first()).toBeVisible();
  const roles = page.getByTestId("audit-roles").first();
  await expect(roles).toContainText("Approved by TEST approval by agent, as Sample Ops One (Ops engineer)");
  await expect(roles).toContainText("Management approval by TEST approval by agent, as Sample Manager (Manager)");
  await expect(roles).toContainText("Done by AWS Systems Manager");
  await expect(roles).toContainText("Checked by");
  await page.screenshot({ path: `${shots}/k6-audit.png`, fullPage: true });

  // 9. Eight days later (only the clock of this browser page is moved): the open notice is marked overdue.
  await page.clock.setFixedTime(new Date(Date.now() + 8 * 86400_000));
  await page.reload();
  const late = page.locator('[data-testid="clock"][data-file="critical-notice.csv"]').filter({ has: page.locator('[data-testid="clock-reply"][data-state="met"]') }).first();
  await expect(late.getByTestId("clock-fix")).toHaveAttribute("data-state", "overdue", { timeout: 60_000 });
  await expect(late.getByTestId("clock-fix")).toContainText("Overdue by 1 day");
  await expect(late.getByTestId("clock-reply")).toHaveAttribute("data-state", "met");
  await page.screenshot({ path: `${shots}/k7-overdue.png`, fullPage: true });
});
