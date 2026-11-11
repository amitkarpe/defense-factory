import { expect, test } from "@playwright/test";
import { showAllAudit } from "./helpers.ts";
import { session, UPDATE } from "./lab-names.ts";

// AWS's own record on the Audit tab (Goal 15). Runs only when asked: DF_E2E_TRAIL=1, near the end of lab/e2e.sh, when the
// actions are old enough for CloudTrail event history (it is a few minutes behind). Needs the bridge role (lab/bridge-role.sh up).
// It only reads.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.skip(!process.env.DF_E2E_TRAIL, "lab only: set DF_E2E_TRAIL=1");

test("lab: AWS's own record. Each action on the Audit tab shows its AWS events, with the person as the name of the session", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  // The bridge works as its own role, not as the lab user.
  const health = await (await page.request.get("/api/health")).json() as { role?: string };
  expect(health.role).toBe("defense-factory-bridge");
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Audit" }).click();
  await showAllAudit(page); // by the time this spec runs, the lines it looks for are older than the newest 25
  const line = (kind: string, text: string) => page.locator("li").filter({ hasText: kind }).filter({ hasText: text }).first();

  // DF_E2E_TRAIL=check-only: only the cost check (part 4). For a quick look with no lab server.
  if (process.env.DF_E2E_TRAIL !== "check-only") {
  // 1. The critical fix: the manager's approval started it, so AWS recorded the commands under the manager's session.
  const fix = line("✅ Approved", "rsync →");
  await fix.getByTestId("trail-open").click();
  const fixTrail = fix.getByTestId("trail");
  await expect(fixTrail).toHaveAttribute("data-state", "found", { timeout: 3 * 60_000 });
  await expect(fixTrail).toContainText(`by the role defense-factory-bridge, session ${session("test-agent-as-Sample-Manager")}.`);
  await expect(fixTrail.locator('[data-testid="trail-write"][data-name="SendCommand"]').filter({ hasText: UPDATE })).toHaveCount(2); // one for each server
  await fix.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/t1-aws-record-fix.png`, fullPage: false });

  // 2. The first approval of that fix started nothing: AWS recorded reads only.
  const first = line("☝️ First approval", "rsync →");
  await first.getByTestId("trail-open").click();
  await expect(first.getByTestId("trail")).toHaveAttribute("data-state", "found", { timeout: 3 * 60_000 });
  await expect(first.getByTestId("trail").locator('[data-testid="trail-write"]').filter({ hasText: UPDATE })).toHaveCount(0);
  await expect(first.getByTestId("trail")).toContainText(`session ${session("test-agent-as-Sample-Ops-One")}.`);

  // 3. The tidy-up: the two deletes are in AWS's record.
  const tidy = line("🧹 Tidy-up approved", "");
  await tidy.getByTestId("trail-open").click();
  const tidyTrail = tidy.getByTestId("trail");
  await expect(tidyTrail).toHaveAttribute("data-state", "found", { timeout: 3 * 60_000 });
  await expect(tidyTrail.locator('[data-testid="trail-write"][data-name="DeleteVolume"]')).toHaveCount(1);
  await expect(tidyTrail.locator('[data-testid="trail-write"][data-name="DeleteSnapshot"]')).toHaveCount(1);
  await expect(tidyTrail).toContainText(`session ${session("test-agent")}.`);
  await tidy.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/t2-aws-record-tidy.png`, fullPage: false });

  }

  // 4. A cost check changes nothing: AWS recorded reads only.
  const check = line("💰 Cost check", "");
  await check.getByTestId("trail-open").click();
  await expect(check.getByTestId("trail")).toHaveAttribute("data-state", "found", { timeout: 3 * 60_000 });
  await expect(check.getByTestId("trail")).toHaveAttribute("data-writes", "0");
  await expect(check.getByTestId("trail")).toContainText("AWS recorded 0 changes and");
  await check.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/t3-aws-record-check.png`, fullPage: false });
});
