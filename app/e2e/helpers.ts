import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const TYPES: Record<string, string> = { pdf: "application/pdf", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

/** Drops one file, or several at once, on the page, the way a person would choose them. PDF and Excel files keep their own type. */
export async function drop(page: Page, ...files: string[]): Promise<void> {
  await page.locator("#advisory-files").setInputFiles(files.map((file) => {
    const name = file.split("/").pop()!;
    return { name, mimeType: TYPES[name.split(".").pop()!.toLowerCase()] ?? "text/plain", buffer: readFileSync(file) };
  }));
}

/**
 * Sample data: a critical fix (curl) waits for the second approval. The Team leader gives it, then the fix runs (Goal 8, as in the lab).
 */
export async function teamLeaderApproves(page: Page): Promise<void> {
  await expect(page.getByTestId("second-approval")).toBeVisible();
  await page.getByTestId("second-approve").click();
  await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 60_000 });
}

/**
 * Drops a file and waits for the review step. On a new server the scanner needs a few minutes;
 * the page says so instead of calling the server safe. Do what a person would do: wait and drop again.
 */
export async function dropUntilScannerReady(page: Page, file: string | string[], firstShot?: string): Promise<void> {
  const review = page.getByTestId("review");
  const files = Array.isArray(file) ? file : [file];
  await drop(page, ...files);
  await expect(review).toBeVisible({ timeout: 120_000 });
  for (let i = 0; i < 30 && (await page.getByTestId("scanner-behind").count()); i++) {
    if (i === 0 && firstShot) await page.screenshot({ path: firstShot, fullPage: true });
    await page.waitForTimeout(45_000);
    await page.getByRole("button", { name: "Other files" }).click();
    await drop(page, ...files);
    await expect(review).toBeVisible({ timeout: 120_000 });
  }
  await expect(page.getByTestId("scanner-behind")).toHaveCount(0);
}

/** How many commands the bridge has sent to servers since it started. Every command goes through one function in the bridge. */
export async function commandsSent(page: Page): Promise<number> {
  const health = await (await page.request.get("/api/health")).json() as { commandsSent?: number };
  expect(typeof health.commandsSent).toBe("number");
  return health.commandsSent!;
}

/** Saves the page as a PDF, the way "Print or save as PDF" does. */
export async function savePdf(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path, format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
}

/** The Audit tab shows the newest 25 lines; this opens all of them (a spec that looks for an older line needs it). */
export async function showAllAudit(page: Page): Promise<void> {
  const more = page.getByTestId("audit-more");
  while (await more.count()) await more.click();
}
