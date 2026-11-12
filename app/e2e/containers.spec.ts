import { expect, test } from "@playwright/test";

// The Container images card on sample data (Goal 12): invented images, no bridge, no AWS.
const WAIT = { timeout: 30_000 };

test("sample data: container images are scanned, a library is found by name, other repos are not scanned, and Audit has the line", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("containers");
  await expect(card.getByTestId("container-summary")).toHaveText("No image check yet.");
  await expect(card.getByTestId("container-due")).toHaveAttribute("data-overdue", "true");
  await card.getByTestId("container-check").click();
  await expect(card.getByTestId("container-image")).toHaveCount(2, WAIT);
  await expect(card.getByTestId("container-summary")).toContainText("1 image has known vulnerabilities: sample-a-old (34, 2 critical).");
  await expect(card.getByTestId("container-summary")).toContainText("2 other repos are not scanned here.");
  await expect(card.locator('[data-testid="container-image"][data-tag="sample-b-current"]')).toContainText("None when scanned");
  await expect(card.locator('[data-testid="container-image"][data-tag="sample-a-old"]')).toContainText("fixed in 3.0.9-1");
  // Which images hold a library: a part of the name is enough.
  await card.getByTestId("container-library").fill("openssl");
  await expect(card.getByTestId("container-holding")).toHaveText("Held by sample-a-old.");
  await card.getByTestId("container-library").fill("nothing-like-this");
  await expect(card.getByTestId("container-holding")).toContainText("No scanned image has a known vulnerability");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line").filter({ hasText: "Container image check" }).first()).toBeVisible();
});
