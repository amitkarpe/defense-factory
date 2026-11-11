import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// Goal 5: ask the memory, and move it. A search box over the log in the Audit tab, and the memory as one file.
// It reads the log and adds nothing new to it (the same file imported again adds no line).
//   DF_E2E_LAB=1 DF_E2E_TOOLS=1 npx playwright test e2e/memory-tools.spec.ts
// Run it after e2e/outcomes.spec.ts (the log then has the hosted confirm).
// DF_E2E_FIXED names a package that was fixed in this log (for example openssl): the search must find its Approve line.
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";
const fixed = process.env.DF_E2E_FIXED ?? "";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_TOOLS, "Set DF_E2E_LAB=1 and DF_E2E_TOOLS=1 to run against the lab.");

test("lab: a question finds what was done; the memory exports to one file and imports with no double line", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Audit" }).click();
  const box = page.locator("#memory-search");
  const result = page.getByTestId("search-result");
  const cards = page.getByRole("listitem").filter({ has: page.getByText(/ops engineer|TEST approval by agent/i) });

  // 1. A question in plain words. The filler words are dropped; the product name is searched.
  await box.fill("What did we do about Confluence?");
  await expect(result).toContainText("for confluence");
  await expect(page.getByText("☁️ Hosted, no action: confirmed").first()).toBeVisible();
  await expect(page.getByText("Confirmed: hosted, no action. Nothing was sent to any server.").first()).toBeVisible();
  await expect(cards.getByText("self-managed-notice.txt", { exact: true })).toHaveCount(0); // the GitLab notice is not about Confluence (the clock card of the Security tab is not part of this list)
  await page.screenshot({ path: `${shots}/s1-search-confluence.png`, fullPage: true });
  // 2. A CVE number.
  await box.fill("CVE-2023-7028");
  await expect(result).toContainText("for cve-2023-7028");
  await expect(page.getByText(/Needs a person: 1/).first()).toBeVisible();
  // 3. A fixed package: the Approve line with its proof.
  if (fixed) {
    await box.fill(`what did we do about ${fixed}?`);
    await expect(result).toContainText(`for ${fixed}`);
    await expect(page.getByText("✅ Approved").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Open proof" }).first()).toBeVisible();
    await page.screenshot({ path: `${shots}/s2-search-fixed.png`, fullPage: true });
  }
  // 4. Something that never came.
  await box.fill("weblogic");
  await expect(result).toHaveText("Nothing in the log for weblogic.");
  await expect(cards).toHaveCount(0);
  await box.fill("");

  // 5. The memory as one file.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export the memory" }).click()]);
  const path = `${shots}/memory-export.json`;
  await download.saveAs(path);
  const file = JSON.parse(readFileSync(path, "utf8")) as { format: string; version: number; entries: { id: string; mode: string }[] };
  expect([file.format, file.version]).toEqual(["defense-factory-memory", 1]);
  expect(file.entries.length).toBeGreaterThan(3);
  expect(file.entries.every((e) => e.mode === "LAB")).toBe(true);
  expect(readFileSync(path, "utf8")).not.toMatch(/\b\d{12}\b|\bi-[0-9a-f]{8,}\b|arn:aws/); // names only: no account number, no resource identifier
  // 6. The same file back in: every line is already here, so nothing is added twice.
  await page.locator("#memory-file").setInputFiles(path);
  await expect(page.getByTestId("memory-note")).toHaveText(`✅ 0 lines added, ${file.entries.length} already here.`);
  // 7. A file that is not a memory file is refused, and the log stays as it is.
  await page.locator("#memory-file").setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from('{"entries":[{"id":"x","kind":"approved"}]}') });
  await expect(page.getByTestId("memory-note")).toHaveText("⚠️ This is not a Defense Factory memory file.");
  await expect(page.getByTestId("imported")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/s3-export-import.png`, fullPage: true });
});
