import { expect, test, type Page } from "@playwright/test";
import { teamLeaderApproves } from "./helpers.ts";
import { readFileSync } from "node:fs";

// The open Low findings after validation cycle 3, part A (#61/14, #56/9, #57/7, #57/8, #64). Sample data only: every /api call is blocked.

const demo = (name: string) => readFileSync(new URL(`../../demo-files/wrong-input/${name}`, import.meta.url));
const noBridge = (page: Page) => page.route("**/api/**", (route) => route.abort());
const audit = (page: Page) => page.getByRole("tabpanel", { name: /Audit/ });

test("#61/14: a file the page cannot open is named in Audit, not \"No readable file\"", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  for (const name of ["not-really-excel.xlsx", "sheet-with-macros.xlsm"]) {
    await page.locator("#advisory-files").setInputFiles({ name, mimeType: "application/octet-stream", buffer: demo(name) });
    await expect(page.getByTestId("review")).toHaveText("❌ Could not read this file");
    await page.getByRole("button", { name: "Other files" }).click();
  }
  // Both at once: the screen says "these files" and names both.
  await page.locator("#advisory-files").setInputFiles(["not-really-excel.xlsx", "sheet-with-macros.xlsm"].map((name) => ({ name, mimeType: "application/octet-stream", buffer: demo(name) })));
  await expect(page.getByTestId("review")).toHaveText("❌ Could not read these files");
  await expect(page.getByText("From not-really-excel.xlsx, sheet-with-macros.xlsm.")).toBeVisible();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(audit(page).getByText("not-really-excel.xlsx, sheet-with-macros.xlsm", { exact: true })).toBeVisible();
  await expect(audit(page).getByText("not-really-excel.xlsx", { exact: true })).toBeVisible();
  await expect(audit(page).getByText("sheet-with-macros.xlsm", { exact: true })).toBeVisible();
  await expect(audit(page).getByText("No readable file")).toHaveCount(0);
});

test("#64: the real reason comes first, and the column hint is only for wrong columns", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  const cases: [string, string, boolean][] = [
    ["notice.txt", "notice.txt: a notice as text is read in the lab only, by the AI agent. Here, use CSV, Excel or JSON", false],
    ["tiny.png", "tiny.png: this is not a text file. Use CSV, Excel or JSON", false],
    ["not-really-excel.xlsx", "not-really-excel.xlsx: this is not a readable Excel file (.xlsx)", false],
    ["sheet-with-macros.xlsm", "sheet-with-macros.xlsm: a file with macros (.xlsm) is not read. Save it as .xlsx", false],
    ["scanner-export.csv", "scanner-export.csv: no column for cve and fixed_version", true],
  ];
  for (const [name, reason, hint] of cases) {
    await page.locator("#advisory-files").setInputFiles({ name, mimeType: "application/octet-stream", buffer: demo(name) });
    const box = page.getByTestId("could-not-read");
    await expect(box.locator("li").first()).toContainText(reason);
    await expect(page.getByTestId("column-help")).toHaveCount(hint ? 1 : 0);
    await page.getByRole("button", { name: "Other files" }).click();
  }
});

test("#56/9: the card and the proof say how lodash is fixed", async ({ page }) => {
  await noBridge(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("how-lodash")).toHaveText("🔧 lodash is a library of the app, installed with npm. The app's npm package is updated, then the version is read back.");
  await expect(page.getByTestId("how-curl")).toContainText("curl is an OS package. The package manager (dnf) updates it");
  await page.getByRole("button", { name: /^Approve fix on/ }).click();
  await teamLeaderApproves(page); // curl is critical: the Team leader gives the second approval
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByTestId("proof-row").filter({ hasText: "lodash" }).first().getByTestId("proof-how")).toContainText("installed with npm");
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test("#57/8: an unticked box looks empty at once, also while it has focus", async ({ page }) => {
    await noBridge(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Use the sample file" }).tap();
    const box = page.getByRole("checkbox", { name: /Include lodash / });
    const fill = () => box.evaluate((el) => getComputedStyle(el).backgroundColor);
    const ticked = await fill();
    await box.tap();
    await expect(box).toHaveAttribute("aria-checked", "false");
    // Read at once, with no wait for a fade: the fill is the empty box's own colour, not the ticked one.
    const now = await fill();
    expect(now).not.toBe(ticked);
    expect(await box.evaluate((el) => document.activeElement === el)).toBe(true);
    expect(await box.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  });

  test("#57/7: the proof table fits a phone: every row is a card, nothing is cut", async ({ page }) => {
    await noBridge(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Use the sample file" }).tap();
    await page.getByRole("button", { name: /^Approve fix on/ }).tap();
    await teamLeaderApproves(page); // curl is critical: the Team leader gives the second approval
    await page.getByRole("button", { name: "Open the proof page" }).tap();
    const table = page.locator("table").first();
    const fits = await table.evaluate((t) => ({ table: t.scrollWidth, box: t.parentElement!.clientWidth }));
    expect(fits.table).toBeLessThanOrEqual(fits.box);
    await expect(page.locator("thead").first()).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});
