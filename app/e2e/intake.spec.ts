import { expect, test, type Page } from "@playwright/test";
import { dropUntilScannerReady } from "./helpers.ts";

// Goal 4, intake: an Excel file reads like a CSV, and many notices at once give one list.
// The same CVE in two files is one row. It approves nothing.
//   DF_E2E_LAB=1 DF_E2E_INTAKE=1 npx playwright test e2e/intake.spec.ts
// Needs lab servers with their findings, the bridge with the sample product register, lab/agent.sh up and the page.
// DF_E2E_EXPECT names the fixes the Excel file must offer, ticked (default: curl-minimal,openssl,sudo).
const dir = "../lab/scenarios";
const expected = (process.env.DF_E2E_EXPECT ?? "curl-minimal,openssl,sudo").split(",").filter(Boolean);
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_INTAKE, "Set DF_E2E_LAB=1 and DF_E2E_INTAKE=1 to run against the lab.");

const tiles = async (page: Page, want: Record<string, number>) => {
  for (const [id, n] of Object.entries(want)) await expect(page.getByTestId(`outcome-${id}`)).toHaveAttribute("data-count", String(n));
};

test("lab: an Excel file gives the right list; three files at once give one list, each CVE once", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  const box = (name: string) => page.getByRole("checkbox", { name: new RegExp(`Include ${name} `) });

  // 1. The Excel sheet alone: three Linux rows, one hosted product, one product we do not use.
  await dropUntilScannerReady(page, `${dir}/vulnerability-sheet.xlsx`);
  await expect(page.getByTestId("review")).toHaveText("2 servers need a fix");
  for (const name of expected) await expect(box(name)).toBeChecked();
  await tiles(page, { fix: expected.length, hosted: 1, "not-ours": 1, person: 0 });
  await expect(page.getByTestId("hosted")).toContainText("Confluence");
  await expect(page.getByTestId("not-ours")).toContainText("cisco-ios-xe");
  await expect(page.getByTestId("agent-note")).toHaveCount(0); // a table needs no AI reader
  await page.screenshot({ path: `${shots}/x1-excel.png`, fullPage: true });
  await page.getByRole("button", { name: "Other files" }).click();

  // 2. Three files at once: the table (CSV), the Excel sheet and a vendor mail. One list.
  await dropUntilScannerReady(page, [`${dir}/lab-advisory.csv`, `${dir}/vulnerability-sheet.xlsx`, `${dir}/self-managed-notice.txt`]);
  await expect(page.getByTestId("review")).toHaveText("2 servers need a fix");
  await expect(page.getByText("From lab-advisory.csv, vulnerability-sheet.xlsx, self-managed-notice.txt.")).toBeVisible();
  for (const name of expected) { await expect(box(name)).toHaveCount(1); await expect(box(name)).toBeChecked(); } // in two files, shown once
  await expect(box("kernel")).not.toBeChecked(); // only the CSV names the kernel; a restart fix starts unticked
  await tiles(page, { fix: expected.length + 1, hosted: 1, "not-ours": 2, person: 1 }); // not ours: cisco-ios-xe and log4j-core
  await expect(page.getByTestId("needs-person")).toContainText("GitLab");
  await expect(page.getByTestId("reply-links").getByRole("button")).toHaveCount(3); // one reply per notice
  await expect(page.getByRole("button", { name: "Approve fix on 2 servers" })).toBeVisible(); // not pressed here
  await page.screenshot({ path: `${shots}/x2-three-files.png`, fullPage: true });

  // The reply for the Excel sheet lists its own rows only. Nothing is approved yet, so it is open.
  await page.getByTestId("reply-links").getByRole("button", { name: "vulnerability-sheet.xlsx" }).click();
  await expect(page.getByTestId("reply-status")).toContainText("Open");
  await expect(page.getByTestId("reply-fix")).toHaveCount(expected.length);
  await expect(page.getByTestId("reply-fix").first()).toContainText("Waiting for approval");
  await expect(page.getByTestId("reply-person")).toHaveCount(0); // GitLab is in the mail, not in the sheet
  await page.screenshot({ path: `${shots}/x3-reply-excel.png`, fullPage: true });
  await page.getByRole("button", { name: "← Back" }).click();

  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText(new RegExp(`2 servers affected\\. Fix: ${expected.length + 1} · Needs a person: 1 · Hosted, no action: 1 · Not ours: 2$`)).first()).toBeVisible();
});
