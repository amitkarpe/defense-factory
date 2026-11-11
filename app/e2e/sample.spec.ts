import { expect, test } from "@playwright/test";
import { drop, teamLeaderApproves } from "./helpers.ts";

// The sample flow needs no AWS. It must keep working with or without the bridge.
test("sample data: drop, approve, proof, audit", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("Sample data. Nothing real runs.");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "7 servers need a fix" })).toBeVisible();
  // curl is rated critical: two approvals, the L1 ops engineer's, then the Team leader's (Goal 8, with sample people).
  await expect(page.getByTestId("critical-why-curl")).toHaveText(/CVE-2023-38545 is rated critical\. It needs two approvals: yours, then the Team leader's\./);
  await page.getByRole("button", { name: "Approve fix on 7 servers: first of two approvals" }).click();
  await expect(page.getByRole("heading", { name: "⏳ Waits for the Team leader's approval" })).toBeVisible();
  await expect(page.getByTestId("second-first")).toHaveText("✅ L1 ops engineer (you)");
  await expect(page.getByTestId("second-person")).toHaveValue("Team leader");
  await expect(page.getByTestId("second-why")).toContainText("curl: CVE-2023-38545 is rated critical");
  await expect(page.getByTestId("second-approve")).toHaveText("✅ Team leader approval: fix 7 servers");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("First approval of a critical fix. It waits for the Team leader's approval. Nothing has run yet.")).toBeVisible();
  await expect(page.getByText("☝️ First approval of a critical fix. Waits for the Team leader", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Security" }).click();
  await teamLeaderApproves(page);
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByText("Sample data. Nothing real was changed.")).toBeVisible();
  await expect(page.getByTestId("proof-approver")).toHaveText("L1 ops engineer (you)");
  await expect(page.getByTestId("proof-second")).toHaveText("Team leader");
  await expect(page.getByTestId("proof-critical")).toContainText("Sample names, by role. Nobody signed in and nothing real ran.");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("7 of 7 servers fixed and checked")).toBeVisible();
  await expect(page.getByTestId("audit-roles").first()).toContainText("Approved by L1 ops engineer (you) · 👥 Second approval by Team leader");
});

test("sample data: the Team leader declines a critical fix; nothing runs", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await page.getByRole("button", { name: /first of two approvals$/ }).click();
  await expect(page.getByTestId("second-approval")).toBeVisible();
  await page.getByRole("button", { name: "Decline" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText(/Nothing ran\. The Team leader's approval was not given\. Reason: Not now/)).toBeVisible();
  await expect(page.getByText(/servers fixed and checked/)).toHaveCount(0);
});

// Excel intake needs no AWS either: the page reads the cell values and hands them on as CSV text.
test("sample data: an Excel file reads like a CSV; a file that is not Excel is refused in plain words", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await drop(page, "../lab/scenarios/vulnerability-sheet.xlsx");
  await expect(page.getByTestId("review")).toHaveText(/servers need a fix/);
  await expect(page.getByText("From vulnerability-sheet.xlsx.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Include openssl / })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Include curl / })).toBeChecked();
  await page.getByRole("button", { name: "Other files" }).click();
  // A text file that only has the .xlsx name.
  await page.locator("#advisory-files").setInputFiles({ name: "broken.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("this is not a spreadsheet") });
  await expect(page.getByTestId("review")).toHaveText("❌ Could not read this file");
  await expect(page.getByTestId("could-not-read")).toContainText("broken.xlsx: this is not a readable Excel file (.xlsx)");
});

// Validator, 11 Nov 2026: the proof of a fix that is not critical said "Approved by Ops engineer (you)" on sample data.
// Its proof has no approver; the page shows the sample role name from the one constant (OPERATOR = SAMPLE_ENGINEER).
test("sample data: the proof of a one-approval fix names the L1 ops engineer", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await page.getByRole("checkbox", { name: /Include curl / }).click(); // curl is critical: without it, one approval is enough
  await page.getByRole("button", { name: /^Approve fix on \d+ servers$/ }).click();
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByTestId("proof-approver")).toHaveText("L1 ops engineer (you)");
  await expect(page.getByText("Approved by", { exact: true })).toBeVisible();
  await expect(page.getByTestId("proof-second")).toHaveCount(0);
});
