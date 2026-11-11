import { expect, test } from "@playwright/test";

// Goal 14: small page features. They need no AWS: the page runs on sample data.
async function sampleReview(page: import("@playwright/test").Page) {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("review")).toHaveText(/servers need a fix/);
}

test("the why switch: hidden by default, always open when on, remembered after a reload", async ({ page }) => {
  await sampleReview(page);
  await expect(page.getByRole("button", { name: "Why?" }).first()).toBeVisible();
  await expect(page.getByText(/^Servers: /)).toHaveCount(0);
  await page.getByTestId("always-why").check();
  await expect(page.getByRole("button", { name: "Why?" })).toHaveCount(0);
  await expect(page.getByText(/^Servers: /).first()).toBeVisible();
  await page.screenshot({ path: "../.e2e-results/g14-why-on.png" });
  await page.reload();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("always-why")).toBeChecked();
  await expect(page.getByText(/^Servers: /).first()).toBeVisible();
  await page.getByTestId("always-why").uncheck();
  await expect(page.getByRole("button", { name: "Why?" }).first()).toBeVisible();
  await expect(page.getByText(/^Servers: /)).toHaveCount(0);
});
