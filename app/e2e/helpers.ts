import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Drops one file on the page, the way a person would choose it. PDFs keep their own type. */
export async function drop(page: Page, file: string): Promise<void> {
  const name = file.split("/").pop()!;
  await page.locator("#advisory-files").setInputFiles({ name, mimeType: /\.pdf$/i.test(name) ? "application/pdf" : "text/plain", buffer: readFileSync(file) });
}

/**
 * Drops a file and waits for the review step. On a new server the scanner needs a few minutes;
 * the page says so instead of calling the server safe. Do what a person would do: wait and drop again.
 */
export async function dropUntilScannerReady(page: Page, file: string, firstShot?: string): Promise<void> {
  const review = page.getByRole("heading", { name: /need(s)? a fix|Nothing to fix automatically|Already handled/ });
  await drop(page, file);
  await expect(review).toBeVisible({ timeout: 120_000 });
  for (let i = 0; i < 30 && (await page.getByTestId("scanner-behind").count()); i++) {
    if (i === 0 && firstShot) await page.screenshot({ path: firstShot, fullPage: true });
    await page.waitForTimeout(45_000);
    await page.getByRole("button", { name: "Other files" }).click();
    await drop(page, file);
    await expect(review).toBeVisible({ timeout: 120_000 });
  }
  await expect(page.getByTestId("scanner-behind")).toHaveCount(0);
}
