import { expect, test } from "@playwright/test";
import { drop } from "./helpers.ts";

// Goal 20 phase B (Issue #99): on patched lab servers where the scanner is silent, a row is "already safe" only with a fixed version from a source the notice
// cannot write. The Security tab and the reply page must say which source. Reads only; nothing is approved. Run after the lab fix, on a bridge with an empty log:
//   DF_E2E_LAB=1 DF_E2E_SOURCE=inspector DF_E2E_FILE=../lab/scenarios/agency-notice.pdf npx playwright test e2e/lab-source.spec.ts
//   DF_E2E_LAB=1 DF_E2E_SOURCE=alas DF_E2E_FILE=../lab/scenarios/alas-curl-notice.csv npx playwright test e2e/lab-source.spec.ts
const source = process.env.DF_E2E_SOURCE ?? "";
const file = process.env.DF_E2E_FILE ?? "";
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";
const LINE: Record<string, RegExp> = {
  inspector: /Amazon Inspector's closed finding for this CVE fixed in \S+, installed \S+\.$/,
  alas: /ALAS2023-\d{4}-\d+ \(Amazon\) fixed in \S+, installed \S+, feed from \d+ \w+ \d{4}\.$/,
};

test.skip(!process.env.DF_E2E_LAB || !LINE[source] || !file, "Set DF_E2E_LAB=1, DF_E2E_SOURCE=inspector|alas and DF_E2E_FILE to run against the lab.");

test(`lab: a row closed by ${source} says its source on the Security tab and on the reply page`, async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  await drop(page, file);
  await expect(page.getByTestId("safe")).toBeVisible({ timeout: 120_000 });
  const lines = page.getByTestId("safe-source");
  await expect(lines.first()).toBeVisible();
  for (const text of await lines.allTextContents()) expect(text.replace(/^CVE-[\d-]+: /, "")).toMatch(LINE[source]);
  await page.screenshot({ path: `${shots}/src-${source}-1-security.png`, fullPage: true });

  await page.getByTestId("reply-links").getByRole("button").first().click();
  const safe = page.getByTestId("reply-safe");
  await expect(safe.first()).toBeVisible();
  for (const text of await safe.locator("dd").allTextContents()) if (/already safe/.test(text)) expect(text).toMatch(/already safe\. .+/);
  await expect(safe.first()).toContainText(source === "alas" ? "ALAS2023-" : "Amazon Inspector's closed finding");
  if (source === "alas") await expect(safe.first().getByRole("link", { name: /^ALAS2023-/ }).first()).toHaveAttribute("href", /^https:\/\/alas\.aws\.amazon\.com\/AL2023\/ALAS2023-\d{4}-\d+\.html$/);
  await page.screenshot({ path: `${shots}/src-${source}-2-reply.png`, fullPage: true });
});
