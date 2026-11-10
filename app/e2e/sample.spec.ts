import { expect, test } from "@playwright/test";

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
