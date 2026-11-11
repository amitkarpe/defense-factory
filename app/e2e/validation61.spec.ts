import { expect, test, type Page } from "@playwright/test";
import { teamLeaderApproves } from "./helpers.ts";
import { readFileSync } from "node:fs";

// Validation cycle 2 (Issue #61), on sample data. No AWS, no lab: every /api call is faked or blocked.
// The High (#61/1) is lab only; its test is the unit test in src/core/validation61.test.ts.

const demo = (name: string) => readFileSync(new URL(`../../demo-files/wrong-input/${name}`, import.meta.url));
const noBridge = (page: Page) => page.route("**/api/**", (route) => route.abort());

test("#61/7: a CSV with only the column names is not an all-clear", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  await page.locator("#advisory-files").setInputFiles({ name: "header-only.csv", mimeType: "text/csv", buffer: demo("header-only.csv") });
  await expect(page.getByTestId("review")).toHaveText("❌ Could not read this file");
  await expect(page.getByTestId("could-not-read")).toContainText("header-only.csv: no rows in this file, only the column names");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText(/^Could not be read\. A person reads it\. header-only\.csv/)).toBeVisible();
});

test("#61/14: a file that is not read is named, and a macro file says how to fix it", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  await page.locator("#advisory-files").setInputFiles({ name: "not-really-excel.xlsx", mimeType: "application/octet-stream", buffer: demo("not-really-excel.xlsx") });
  await expect(page.getByText("From not-really-excel.xlsx.")).toBeVisible();
  await page.getByRole("button", { name: "Other files" }).click();
  await page.locator("#advisory-files").setInputFiles({ name: "sheet-with-macros.xlsm", mimeType: "application/octet-stream", buffer: demo("sheet-with-macros.xlsm") });
  await expect(page.getByTestId("could-not-read")).toContainText("sheet-with-macros.xlsm: a file with macros (.xlsm) is not read. Save it as .xlsx");
});

test("#61/8: the sample demo can run twice in a row", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "7 servers need a fix" })).toBeVisible();
  await page.getByRole("button", { name: /^Approve fix on/ }).click();
  await teamLeaderApproves(page); // curl is critical: the Team leader gives the second approval
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("handled")).toContainText("Handled before");
  await expect(page.getByTestId("sample-again")).toContainText("Start the demo again: clear the sample log.");
  await page.getByTestId("sample-again").getByRole("button", { name: "Clear sample log" }).click();
  await expect(page.getByTestId("sample-again")).toContainText("Clear the whole sample log?");
  await page.getByTestId("sample-again").getByRole("button", { name: "Yes, clear it" }).click();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "7 servers need a fix" })).toBeVisible();
  await expect(page.getByTestId("handled")).toHaveCount(0);
});

test("#61/9 and #61/13: the way to real servers asks once; with no bridge, Operations names the command", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("ops-sample")).toContainText("start the page with npm run lab");
  await expect(page.getByTestId("mode-switch")).toHaveCount(0);

  // With a bridge: "Use the lab" asks first, and Cancel keeps sample data.
  await page.unroute("**/api/**");
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const body: Record<string, unknown> = {
      "/api/health": { ok: true, approval: "TEST", approver: "test-agent", region: "lab" },
      "/api/servers": { servers: [] }, "/api/ledger": { entries: [] }, "/api/people": { file: false, people: [], problems: [] },
    };
    return path in body ? route.fulfill({ json: body[path] }) : route.abort();
  });
  await page.reload();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("ops-sample")).toContainText("press “Use the lab” at the top");
  await page.getByTestId("mode-switch").click();
  await expect(page.getByTestId("lab-confirm")).toContainText("Real servers. Continue?");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("mode")).toHaveText("Sample data. Nothing real runs.");
  await page.getByTestId("mode-switch").click();
  await page.getByTestId("lab-yes").click();
  await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
  // The way back needs no confirm.
  await page.getByTestId("mode-switch").click();
  await expect(page.getByTestId("mode")).toHaveText("Sample data. Nothing real runs.");
});

test("#61/10: a dropped file line in Audit has no approval badge; an approval line has it", async ({ page }) => {
  const at = new Date().toISOString();
  await page.addInitScript(() => { try { localStorage.setItem("defense-factory.mode", "lab"); } catch { /* none */ } });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const entries = [
      { id: "a", at, kind: "approved", mode: "LAB", approval: "TEST", who: "TEST approval by agent", what: "approved-line.csv", outcome: "2 of 2 servers fixed and checked" },
      { id: "d", at, kind: "drop", mode: "LAB", approval: "TEST", who: "TEST approval by agent", what: "dropped-line.csv", outcome: "1 item read" },
    ];
    const body: Record<string, unknown> = {
      "/api/health": { ok: true, approval: "TEST", approver: "test-agent", region: "lab" },
      "/api/servers": { servers: [] }, "/api/ledger": { entries }, "/api/people": { file: false, people: [], problems: [] },
    };
    return path in body ? route.fulfill({ json: body[path] }) : route.abort();
  });
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
  await page.getByRole("tab", { name: "Audit" }).click();
  const card = (what: string) => page.getByRole("tabpanel", { name: /Audit/ }).locator("li").filter({ hasText: what });
  await expect(card("approved-line.csv").getByText("Test approval by agent. Not a human approval.")).toBeVisible();
  await expect(card("dropped-line.csv").getByText("🧪 Lab")).toBeVisible();
  // The bridge names the actor of a lab test "TEST approval by agent". On a drop line that name must not show either (cycle 4 and 5).
  await expect(card("dropped-line.csv").getByText(/approval by agent/i)).toHaveCount(0);
  await expect(card("dropped-line.csv").getByTestId("audit-line-who")).toHaveText("Test agent");
  await expect(card("approved-line.csv").getByTestId("audit-line-who")).toHaveText("TEST approval by agent");
});
