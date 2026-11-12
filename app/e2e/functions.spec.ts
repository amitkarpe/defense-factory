import { expect, test } from "@playwright/test";

// The Functions card on sample data (Goal 13): invented functions, no bridge, no AWS.
const WAIT = { timeout: 30_000 };

test("sample data: functions are checked, an old runtime and an old library are found, other functions are only counted, and Audit has the line", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("functions");
  await expect(card.getByTestId("function-summary")).toHaveText("No function check yet.");
  await expect(card.getByTestId("function-due")).toHaveAttribute("data-overdue", "true");
  await card.getByTestId("function-check").click();
  await expect(card.getByTestId("function-item")).toHaveCount(2, WAIT);
  await expect(card.getByTestId("function-summary")).toContainText("1 function runs a runtime that AWS no longer supports: sample-fn-old-runtime");
  await expect(card.getByTestId("function-summary")).toContainText("3 other functions are not touched here.");
  await expect(card.locator('[data-testid="function-item"][data-name="sample-fn-old-library"]')).toContainText("fixed in 1.26.19");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line").filter({ hasText: "Function check" }).first()).toBeVisible();
});

test("sample data: one Approve moves the runtime and the library, and the proof shows both sources and what the function says", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("functions");
  await card.getByTestId("function-check").click();
  await expect(card.getByTestId("function-item")).toHaveCount(2, WAIT);
  await expect(card.getByTestId("function-approve")).toContainText("fix 2 functions");
  await card.getByTestId("function-approve").click();
  await expect(card.getByTestId("function-done")).toHaveAttribute("data-ok", "true", WAIT);
  await expect(card.getByTestId("function-done")).toContainText("2 of 2 functions proven fixed.");
  await expect(card.getByTestId("function-approve")).toHaveCount(0);
  await expect(card.getByTestId("function-proof-runtime")).toHaveAttribute("data-state", "fixed");
  const rows = card.getByTestId("function-proof-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-state", "fixed");
  await expect(card.getByTestId("function-proof-approver")).toHaveText("L1 ops engineer (you)");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line").filter({ hasText: "Function fixes approved" }).first()).toBeVisible();
});
