import { expect, test, type Page } from "@playwright/test";
import { teamLeaderApproves } from "./helpers.ts";

// Validation cycle 6 (Issue #91), sample part: findings 2 to 6, on sample data. No AWS, no lab, no bridge.

async function open(page: Page) {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("Sample data. Nothing real runs.");
}
const auditLine = (page: Page, label: string) => page.getByTestId("audit-line").filter({ has: page.getByText(label, { exact: true }) });

test("#91/2a: a reload ends a first approval that waits; Audit and the page agree", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await page.getByRole("button", { name: /first of two approvals$/ }).click();
  await expect(page.getByTestId("second-approval")).toBeVisible();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(auditLine(page, "☝️ First approval of a critical fix. Waits for the Team leader")).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole("button", { name: "Use the sample file" })).toBeVisible(); // the page lost the waiting fix
  await page.getByRole("tab", { name: "Audit" }).click();
  const line = auditLine(page, "☝️ First approval of a critical fix");
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("It ended before the Team leader's approval: the page was reloaded, or 6 hours passed. Nothing ran.");
  await expect(page.getByText("Waits for the Team leader")).toHaveCount(0);
});

test("#91/2b and #91/5: a promotion stays after a reload, and a sample drop says why it still waits", async ({ page }) => {
  await open(page);
  await page.getByRole("tab", { name: "Operations" }).click();
  const type = page.locator('[data-testid="earned-type"][data-type="package"]');
  await type.getByTestId("earned-promote").click();
  await expect(page.getByTestId("earned-no-auto")).toHaveText("On sample data a promoted fix type does not start by itself: press Approve. In the lab it starts when its notice is dropped.");
  await page.getByTestId("earned-promote-yes").click();
  await expect(type).toHaveAttribute("data-state", "promoted");
  await page.reload();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(type).toHaveAttribute("data-state", "promoted"); // as the Audit line says
  await expect(type.getByTestId("earned-promoted")).toContainText("by Manager.");
  await expect(type.getByTestId("earned-promoted")).toContainText("On sample data a promoted fix type does not start by itself");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(auditLine(page, "⭐ Fix type promoted (sample: press Approve)")).toHaveCount(1);
  // The sample notice has a critical fix: the lab would not start it by itself either, and the page gives that reason.
  await page.getByRole("tab", { name: "Security" }).click();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("auto-skipped")).toHaveText("⚡ Not started by itself: it has a critical fix. This notice waits for Approve.");
  // A notice the lab would start by itself: sample data says that it does not.
  await page.getByRole("button", { name: "Other files" }).click();
  await page.locator("#advisory-files").setInputFiles({ name: "lodash.csv", mimeType: "text/csv", buffer: Buffer.from("cve,package,fixed_version,severity\nCVE-2020-28500,lodash,4.17.21,Medium\n") });
  await expect(page.getByTestId("auto-skipped")).toHaveText("⚡ On sample data a promoted fix type does not start by itself: press Approve. In the lab it starts when its notice is dropped.");
  await expect(page.getByRole("button", { name: /^Approve fix on 2 servers$/ })).toBeVisible();
});

test("#91/3 and #91/4: the person filter finds the fix this person approved; the kind filter uses the line's name", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await page.getByRole("button", { name: /first of two approvals$/ }).click();
  await teamLeaderApproves(page);
  await page.getByRole("tab", { name: "Audit" }).click();
  await page.getByTestId("audit-who").selectOption("L1 ops engineer (you)");
  await expect(auditLine(page, "✅ Approved")).toHaveCount(1);
  await expect(auditLine(page, "✅ Approved")).toContainText("Approved by L1 ops engineer (you) · 👥 Second approval by Team leader");
  await expect(auditLine(page, "☝️ First approval of a critical fix")).toHaveCount(1);
  await page.getByTestId("audit-who").selectOption("Team leader");
  await expect(page.getByTestId("audit-line")).toHaveCount(1);
  await page.getByTestId("audit-who").selectOption("");
  // One name: the option is the line's own words. The line no longer waits: the Team leader decided.
  await expect(page.getByTestId("audit-kind").locator("option", { hasText: "First approval" })).toHaveText("First approval of a critical fix");
  await expect(page.getByText("Waits for a manager")).toHaveCount(0);
  await page.getByTestId("audit-kind").selectOption({ label: "First approval of a critical fix" });
  await expect(page.getByTestId("audit-line")).toHaveCount(1);
  await expect(auditLine(page, "☝️ First approval of a critical fix")).toContainText("The Team leader gave the second approval");
});

test("#91/6: on sample data the reason for a broken mail names mail files", async ({ page }) => {
  await open(page);
  await page.locator("#advisory-files").setInputFiles({ name: "garbage.eml", mimeType: "message/rfc822", buffer: Buffer.from([0, 1, 2, 3, 255, 254, 0, 7, 0, 0, 9]) });
  await expect(page.getByTestId("could-not-read").locator("li").first())
    .toContainText("garbage.eml: this is not a text file. Use CSV, Excel or JSON, or a mail file (.eml) with one of these attached");
});
