import { expect, test } from "@playwright/test";
import { server } from "./lab-names.ts";
import { writeFileSync } from "node:fs";
import { savePdf } from "./helpers.ts";

// Weekly patching in the lab (Goal 6). Runs only when asked: DF_E2E_PATCHING=1, with the bridge and two lab servers up.
// It installs every approved patch, so it runs last in lab/e2e.sh. The Approve is pressed by an agent: a TEST approval.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const SERVERS = [server("a"), server("b")];

test.skip(!process.env.DF_E2E_PATCHING, "lab only: set DF_E2E_PATCHING=1");

test("lab: weekly patching. One click scans; Approve installs one server at a time; proof, audit and the rhythm", async ({ page }) => {
  test.setTimeout(75 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("patching");
  await expect(card.getByTestId("patch-summary")).toBeVisible({ timeout: 60_000 });

  // The rhythm: the stack owns a weekly scan. An install is due now, because there was none.
  await expect(card.getByTestId("patch-schedule")).toHaveAttribute("data-found", "true");
  await expect(card.getByTestId("patch-schedule")).toContainText("Scan only, every Monday at 10:00 SGT");
  await expect(card.getByTestId("patch-due")).toHaveAttribute("data-overdue", "true");

  // 1. One click scans both servers. Nothing changes on them.
  await card.getByTestId("patch-scan").click();
  await expect(card.getByTestId("patch-running")).toContainText("Scanning");
  await expect(card.getByTestId("patch-approve")).toBeVisible({ timeout: 12 * 60_000 });
  const before: Record<string, number> = {};
  for (const s of SERVERS) {
    const row = card.getByTestId(`patch-server-${s}`);
    await expect(row).toHaveAttribute("data-operation", "Scan");
    before[s] = Number(await row.getAttribute("data-missing"));
    expect(before[s]).toBeGreaterThan(0);
    expect(Number(await row.getAttribute("data-security"))).toBeGreaterThan(0);
  }
  await card.getByRole("button", { name: /^Show the \d+ patch/ }).click();
  expect(await card.getByTestId("patch-list").locator("li").count()).toBeGreaterThan(0);
  await expect(card.getByRole("checkbox", { name: "Restart the servers after the install" })).toHaveAttribute("aria-checked", "false"); // no restart unless ticked
  await page.screenshot({ path: `${shots}/w1-scanned.png`, fullPage: true });
  writeFileSync(`${shots}/patching-page-before.json`, JSON.stringify(before));

  // 2. Approve. One server at a time: while the first one works, the second one waits.
  await card.getByTestId("patch-approve").click();
  await expect(card.getByTestId("patch-running")).toContainText("One server at a time");
  await expect(card.getByTestId(`patch-result-${SERVERS[0]}`)).toHaveAttribute("data-status", "installing", { timeout: 60_000 });
  await expect(card.getByTestId(`patch-result-${SERVERS[1]}`)).toHaveAttribute("data-status", "waiting");
  await page.screenshot({ path: `${shots}/w2-installing.png`, fullPage: true });
  await expect(card.getByTestId("patch-done")).toBeVisible({ timeout: 60 * 60_000 });
  const after: Record<string, { missing: number; pending: number }> = {};
  for (const s of SERVERS) {
    await expect(card.getByTestId(`patch-result-${s}`)).toHaveAttribute("data-status", "installed");
    const row = card.getByTestId(`patch-server-${s}`);
    await expect(row).toHaveAttribute("data-operation", "Install");
    await expect(row).toHaveAttribute("data-missing", "0");
    after[s] = { missing: 0, pending: Number(await row.getAttribute("data-pending")) };
  }
  writeFileSync(`${shots}/patching-page-after.json`, JSON.stringify(after));
  await expect(card.getByTestId("patch-due")).toHaveAttribute("data-overdue", "false"); // the next install is due in a week
  await expect(card.getByTestId("patch-approve")).toHaveCount(0); // nothing is left to approve
  await page.screenshot({ path: `${shots}/w3-installed.png`, fullPage: true });

  // 3. The proof: before and after, who approved, and which servers wait for a restart.
  await card.getByTestId("patch-proof-open").click();
  const proof = page.getByTestId("patch-proof");
  await expect(proof.getByTestId("patch-proof-outcome")).toContainText("Installed and read back on 2 servers");
  await expect(proof.getByTestId("patch-proof-approver")).toHaveText("TEST approval by agent");
  await expect(proof).toContainText("Not a human approval");
  for (const s of SERVERS) {
    const row = proof.getByTestId(`patch-proof-${s}`);
    await expect(row).toHaveAttribute("data-before", String(before[s]));
    await expect(row).toHaveAttribute("data-after", "0");
    await expect(row).toHaveAttribute("data-status", "installed");
  }
  if (SERVERS.some((s) => after[s].pending > 0)) await expect(proof.getByTestId("patch-proof-pending")).toContainText("Restart pending");
  await page.screenshot({ path: `${shots}/w4-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/patching-proof.pdf`);

  // 4. After a reload, from the log on disk: the Audit lines and the same proof.
  await page.reload();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("🩹 Patches approved").first()).toBeVisible();
  await expect(page.getByText("🔍 Patch scan").first()).toBeVisible();
  await expect(page.getByText(/^Installed and read back on 2 servers/).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/w5-audit.png`, fullPage: true });
  await page.getByTestId("patch-proof-from-audit").first().click();
  await expect(page.getByTestId("patch-proof-outcome")).toContainText("Installed and read back on 2 servers");
  await page.getByRole("button", { name: "← Back" }).click();

  // 5. The Operations tab after the reload: last scan, last install and the next due date are shown.
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(card.getByTestId("patch-summary")).toContainText("every approved patch", { timeout: 60_000 });
  await expect(card.getByTestId("patch-rhythm")).not.toContainText("None yet");
  await expect(card.getByTestId("patch-last-proof")).toBeVisible();
});
