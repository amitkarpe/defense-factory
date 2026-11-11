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

test("the Audit filter: by kind and by person, newest 25 first, Show more adds 25", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  const lines = Array.from({ length: 60 }, (_, i) => ({
    id: `2026-11-01T00:${String(i).padStart(2, "0")}:00.000Z-t${i}`, at: `2026-11-01T00:${String(i).padStart(2, "0")}:00Z`, mode: "MOCK",
    who: i % 3 === 0 ? "Ana" : "Ben", kind: i % 2 === 0 ? "patch-scan" : "cost-check", what: `Sample line ${i}`, outcome: "ok",
  })).reverse(); // newest first, like the log
  await page.addInitScript((l) => { try { if (!localStorage.getItem("seeded")) { localStorage.setItem("defense-factory.ledger.v1", JSON.stringify(l)); localStorage.setItem("seeded", "1"); } } catch { /* blocked */ } }, lines);
  await page.goto("/");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line")).toHaveCount(25);
  await page.getByTestId("audit-more").click();
  await expect(page.getByTestId("audit-line")).toHaveCount(50);
  await page.getByTestId("audit-more").click();
  await expect(page.getByTestId("audit-line")).toHaveCount(60);
  await expect(page.getByTestId("audit-more")).toHaveCount(0);
  await page.getByTestId("audit-kind").selectOption("cost-check");
  await expect(page.getByTestId("audit-line")).toHaveCount(25); // 30 lines of this kind, back to the first page
  await page.getByTestId("audit-who").selectOption("Ana");
  await expect(page.getByTestId("audit-line")).toHaveCount(10); // cost-check is odd i; Ana is i % 3 === 0 -> i = 3, 9, ... 57 = 10 lines
  // A line's full label matches the lines only, never a filter option (the lab specs count lines this way).
  await expect(page.getByText("💰 Cost check")).toHaveCount(10);
  await page.screenshot({ path: "../.e2e-results/g14-audit-filter.png" });
  await page.getByTestId("audit-kind").selectOption("patch-scan");
  await page.getByTestId("audit-who").selectOption("Ben");
  await page.getByTestId("audit-kind").selectOption("cost-check");
  await expect(page.getByTestId("audit-line")).toHaveCount(20);
  await page.getByTestId("audit-kind").selectOption("");
  await page.getByTestId("audit-who").selectOption("");
  await expect(page.getByTestId("audit-line")).toHaveCount(25);
});
