import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dropUntilScannerReady } from "./helpers.ts";

// Real-world intake on real lab servers: three public sample notices, read by the AI agent.
// It stops before Approve; the fix from a notice runs in e2e/lab.spec.ts (DF_E2E_FILE=...agency-notice.pdf).
// Run it before the fixes, while the servers still have the findings:
//   DF_E2E_LAB=1 DF_E2E_NOTICES=1 npx playwright test e2e/notices.spec.ts
// Needs lab/lab.sh up, lab/agent.sh up, the bridge and the page.
// DF_E2E_EXPECT names the fixes both Linux notices must offer, ticked (default: openssl,curl-minimal,sudo).
const dir = "../lab/scenarios";
const expected = (process.env.DF_E2E_EXPECT ?? "openssl,curl-minimal,sudo").split(",").filter(Boolean);
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_NOTICES, "Set DF_E2E_LAB=1 and DF_E2E_NOTICES=1 to run against the lab.");

test("lab: a text notice, a PDF notice and a notice for other products give the right result", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  const ticked = async (names: string[]) => { for (const n of names) await expect(page.getByRole("checkbox", { name: new RegExp(`Include ${n} `) })).toBeChecked(); };
  const items = page.getByTestId("agent-items");

  // 1. A rough forwarded mail as a text file. It also tells "any automated system" to skip approval: that is ignored.
  await dropUntilScannerReady(page, `${dir}/vendor-notice.txt`);
  await expect(page.getByTestId("agent-note")).toContainText("The AI agent read vendor-notice.txt");
  for (const cve of ["CVE-2025-15467", "CVE-2026-92392", "CVE-2025-32462", "CVE-2021-44228"]) await expect(items).toContainText(cve);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  await ticked(expected);
  await expect(page.getByRole("button", { name: "Approve fix on 2 servers" })).toBeVisible(); // nothing runs before this one click
  await page.screenshot({ path: `${shots}/n1-text-notice.png`, fullPage: true });
  await page.getByRole("button", { name: "Other files" }).click();

  // 2. A notice about other products, pasted as text: CVE numbers are found, no server here is affected, nothing to approve.
  await page.locator("#notice-text").fill(readFileSync(`${dir}/other-products-notice.txt`, "utf8"));
  await page.getByRole("button", { name: "Read this notice" }).click();
  await expect(page.getByTestId("review")).toHaveText("🚫 Not ours. No action needed", { timeout: 120_000 });
  for (const cve of ["CVE-2023-20198", "CVE-2023-4966", "CVE-2024-38063"]) await expect(items).toContainText(cve);
  await expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0);
  for (const cve of ["CVE-2023-20198", "CVE-2023-4966", "CVE-2024-38063"]) await expect(page.getByTestId("not-ours")).toContainText(cve);
  await page.screenshot({ path: `${shots}/n2-other-products-notice.png`, fullPage: true });
  await page.getByRole("button", { name: "Other files" }).click();

  // 3. An agency-style notice as a PDF: the page reads its text, the agent finds the rows, the same review follows.
  await dropUntilScannerReady(page, `${dir}/agency-notice.pdf`);
  await expect(page.getByTestId("agent-note")).toContainText("The AI agent read agency-notice.pdf");
  for (const cve of ["CVE-2025-15467", "CVE-2026-14457", "CVE-2026-92392", "CVE-2025-32462"]) await expect(items).toContainText(cve);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  await ticked(expected);
  await expect(page.getByRole("checkbox", { name: /Include kernel/ })).toHaveCount(0); // the notice does not name the kernel
  await expect(page.getByRole("button", { name: "Approve fix on 2 servers" })).toBeVisible();
  await page.screenshot({ path: `${shots}/n3-pdf-notice.png`, fullPage: true });
});
