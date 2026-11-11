import { expect, test } from "@playwright/test";
import { server } from "./lab-names.ts";
import { drop, savePdf } from "./helpers.ts";

// Earned automation in the lab (Goal 11). Runs only when asked: DF_E2E_EARNED=1, with lab servers, the bridge started with
// DF_APPROVER=test-agent, a people list (the sample list is lab/scenarios/people.json), and a log in which the fix type
// "Package update, no restart" has a clean record (lab/e2e.sh runs this after the main fix and the scanner's agreement).
// Before it starts, lab/e2e.sh breaks the update of bind on server a (lab/lab.sh fault a 'bind*').
// The promotion here is a TEST promotion by an agent, under a sample name, in the log of this test.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const vim = "../lab/scenarios/earned-vim-notice.csv";
const bind = "../lab/scenarios/earned-bind-notice.csv";

test.skip(!process.env.DF_E2E_EARNED, "lab only: set DF_E2E_EARNED=1");

test("lab: earned automation. A clean record, a promotion, a fix with no Approve, and a failure that demotes at once", async ({ page }) => {
  test.setTimeout(60 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await expect(page.getByTestId("person")).toHaveValue("Sample Ops One", { timeout: 60_000 });

  // 1. The record of each fix type, on the Operations tab. The no-restart type has a clean record; the restart type can never be promoted.
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("earned");
  const pkg = card.locator('[data-testid="earned-type"][data-type="package"]');
  await expect(pkg).toHaveAttribute("data-state", "ready", { timeout: 15 * 60_000 });
  expect(Number(await pkg.getAttribute("data-streak"))).toBeGreaterThanOrEqual(5);
  await expect(pkg.getByTestId("earned-record")).toContainText(/fixes in a row from \d+ runs, each read back from the server and confirmed by the scanner/);
  await expect(card.locator('[data-testid="earned-type"][data-type="package-restart"]')).toHaveAttribute("data-state", "never");
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/e1-record.png`, fullPage: true });

  // 2. An ops engineer cannot promote. The bridge refuses; nothing changes.
  await pkg.getByTestId("earned-promote").click();
  await expect(pkg.getByTestId("earned-confirm")).toContainText("Nobody presses Approve");
  await expect(pkg.getByTestId("earned-limit")).toHaveValue("2");
  await pkg.getByTestId("earned-promote-yes").click();
  await expect(card.getByTestId("earned-problem")).toContainText("Only a manager can promote a fix type.");
  await expect(pkg).toHaveAttribute("data-state", "ready");

  // 3. The manager picks their name and promotes.
  await page.getByTestId("person").selectOption("Sample Manager");
  await pkg.getByTestId("earned-promote-yes").click();
  await expect(pkg).toHaveAttribute("data-state", "promoted", { timeout: 30_000 });
  await expect(pkg.getByTestId("earned-promoted")).toContainText("Sample Manager (Manager)");
  await expect(pkg.getByTestId("earned-promoted")).toContainText("at most 2 servers in one run");
  await page.screenshot({ path: `${shots}/e2-promoted.png`, fullPage: true });

  // 4. The ops engineer drops a notice with a no-restart fix (vim). It starts by itself: nobody presses Approve.
  await page.getByTestId("person").selectOption("Sample Ops One");
  await page.getByRole("tab", { name: "Security" }).click();
  await drop(page, vim);
  const banner = page.getByTestId("auto-banner");
  await expect(banner).toBeVisible({ timeout: 3 * 60_000 });
  await expect(banner).toContainText("Started with no Approve.");
  await expect(banner).toContainText("Sample Manager (Manager)");
  await expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 20 * 60_000 });
  await expect(page.getByText("2 of 2 servers are on the safe version.")).toBeVisible();
  await page.screenshot({ path: `${shots}/e3-ran-with-no-approve.png`, fullPage: true });

  // 5. The proof says that there was no Approve, and who promoted the fix type.
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
  await expect(page.getByTestId("proof-approver")).toHaveText("Nobody. No Approve: promoted fix type");
  await expect(page.getByTestId("proof-auto")).toContainText("This fix started with no Approve.");
  await expect(page.getByTestId("proof-auto")).toContainText("was promoted by TEST approval by agent, as Sample Manager (Manager)");
  await expect(page.getByText("2 of 2 servers fixed and checked again.")).toBeVisible();
  await page.screenshot({ path: `${shots}/e4-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/earned-proof.pdf`);
  await page.getByRole("button", { name: "← Back" }).click();

  // 6. The next notice (bind) also starts by itself. Its update was broken on purpose on server a: the run stops there, server b is not touched.
  await page.getByRole("button", { name: "Start again" }).click();
  await drop(page, bind);
  await expect(banner).toBeVisible({ timeout: 3 * 60_000 });
  await expect(page.getByRole("heading", { name: "Stopped. Not everything was fixed" })).toBeVisible({ timeout: 20 * 60_000 });
  await expect(page.getByTestId("partial-state")).toContainText(`${server("b")}: not touched.`);
  await page.screenshot({ path: `${shots}/e5-failed.png`, fullPage: true });

  // 7. That one failure ended the promotion at once. The bridge wrote the line by itself; the count is 0 again.
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(pkg).toHaveAttribute("data-state", "earning", { timeout: 60_000 });
  await expect(pkg).toHaveAttribute("data-streak", "0");
  await expect(pkg.getByTestId("earned-demoted")).toContainText("Defense Factory, by itself");
  await expect(pkg.getByTestId("earned-demoted")).toContainText("did not complete");
  await expect(pkg.getByTestId("earned-promote")).toHaveCount(0);
  await card.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/e6-demoted.png`, fullPage: true });

  // 8. The same notice again: nothing starts by itself. It waits for Approve, as before the promotion.
  await page.getByRole("tab", { name: "Security" }).click();
  await page.getByRole("button", { name: "Start again" }).click();
  await drop(page, bind);
  await expect(page.getByTestId("review")).toBeVisible({ timeout: 3 * 60_000 });
  await expect(page.getByRole("button", { name: /^Approve fix/ })).toBeVisible();
  await expect(banner).toHaveCount(0);
  await page.screenshot({ path: `${shots}/e7-waits-for-approve.png`, fullPage: true });

  // 9. Audit: the promotion with the manager's name, the two fixes with no Approve, and the demotion.
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("⭐ Fix type promoted: runs with no Approve").first()).toBeVisible();
  await expect(page.getByText("⚡ Ran with no Approve")).toHaveCount(2);
  await expect(page.getByText("⛔ Fix type demoted: waits for Approve again").first()).toBeVisible();
  const roles = page.getByTestId("audit-roles").filter({ hasText: "No Approve." }).first();
  await expect(roles).toContainText("Notice dropped by TEST approval by agent, as Sample Ops One (Ops engineer)");
  await expect(roles).toContainText("Fix type promoted by TEST approval by agent, as Sample Manager (Manager)");
  await page.screenshot({ path: `${shots}/e8-audit.png`, fullPage: true });
});
