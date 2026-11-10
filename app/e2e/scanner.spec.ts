import { expect, test } from "@playwright/test";

// The second check, on the page: after a real fix, Amazon Inspector agrees and the proof shows the measured time.
// Runs after e2e/lab.spec.ts, against the same lab servers:
//   DF_E2E_LAB=1 DF_E2E_SCANNER=1 npx playwright test e2e/scanner.spec.ts
// It reads only. DF_E2E_SCANNER_MINUTES sets how long to wait (default 45).
const minutes = Number(process.env.DF_E2E_SCANNER_MINUTES ?? 45);
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_SCANNER, "Set DF_E2E_LAB=1 and DF_E2E_SCANNER=1 to wait for the scanner.");

test("lab: the scanner agrees, with the measured time on the proof", async ({ page }) => {
  test.setTimeout((minutes + 2) * 60_000);
  await page.goto("/");
  await page.getByRole("tab", { name: "Audit" }).click();
  await page.getByRole("button", { name: "Open proof" }).first().click(); // the newest approved fix
  const line = page.getByTestId("scanner");
  await expect(line).toContainText("Second check:");
  await page.screenshot({ path: `${shots}/7a-scanner-waiting-or-done.png`, fullPage: true });
  // The open proof page asks the log again every 15 seconds; no reload is needed.
  await expect(line).toContainText(/The scanner agrees, (\d+ seconds|about \d+ minutes) after the fix\./, { timeout: minutes * 60_000 });
  await page.screenshot({ path: `${shots}/7-scanner-agrees.png`, fullPage: true });
});
