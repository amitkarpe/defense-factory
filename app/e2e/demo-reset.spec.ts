import { expect, test } from "@playwright/test";

// The demo pack (demo/reset.sh): opening the page with ?reset forgets the sample log and starts the cards over.
test("sample data: ?reset empties the sample log and drops the parameter", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("functions");
  await card.getByTestId("function-check").click();
  await expect(card.getByTestId("function-item")).toHaveCount(2, { timeout: 30_000 });
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line").first()).toBeVisible();
  await page.goto("/?reset");
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line")).toHaveCount(0);
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("functions").getByTestId("function-summary")).toHaveText("No function check yet.");
});
