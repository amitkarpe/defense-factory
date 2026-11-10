import { expect, test } from "@playwright/test";
import { drop } from "./helpers.ts";

// The sample flow needs no AWS. It must keep working with or without the bridge.
test("sample data: drop, approve, proof, audit", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("Sample data. Nothing real runs.");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "7 servers need a fix" })).toBeVisible();
  await page.getByRole("button", { name: "Approve fix on 7 servers" }).click();
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByText("Sample data. Nothing real was changed.")).toBeVisible();
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("7 of 7 servers fixed and checked")).toBeVisible();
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
  await expect(page.getByTestId("review")).toHaveText("Nothing to fix automatically");
  await page.getByText("1 row could not be read").click();
  await expect(page.getByText("broken.xlsx: this is not a readable Excel file (.xlsx)")).toBeVisible();
});
