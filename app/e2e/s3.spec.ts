import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { savePdf } from "./helpers.ts";

// S3 buckets in the lab (Goal 16, Issue #46). Runs only when asked: DF_E2E_S3=1, with the bridge up, Prowler on this Mac, and the two sample buckets
// planted (lab/lab.sh buckets plant). The Approve is pressed by an agent: a TEST approval. lab/e2e.sh reads AWS back before and after, without the bridge.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const FIXES = ["block-public", "bucket-tls", "bucket-versioning"];

test.skip(!process.env.DF_E2E_S3, "lab only: set DF_E2E_S3=1");

test("lab: S3 buckets. Prowler finds the two sample buckets; three fixes after one Approve; AWS and Prowler agree; proof and audit", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("rules");

  // 1. One click: Prowler reads the whole lab account. Nothing is changed.
  await card.getByTestId("rule-check").click();
  await expect(card.getByTestId("rule-running")).toHaveAttribute("data-kind", "check");
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-ok", "true", { timeout: 20 * 60_000 });
  await expect(card.getByTestId("rule-summary")).toHaveAttribute("data-fixable", /^[1-9]\d*$/, { timeout: 60_000 });

  // 2. Three offers, each only for this lab's sample buckets: a lacks all three settings, b lacks versioning. The other buckets are report only.
  await expect(card.getByTestId("rule-offer-block-public")).toHaveAttribute("data-targets", "1");
  await expect(card.getByTestId("rule-offer-bucket-tls")).toHaveAttribute("data-targets", "1");
  await expect(card.getByTestId("rule-offer-bucket-versioning")).toHaveAttribute("data-targets", "2");
  for (const fix of FIXES) await expect(card.getByTestId(`rule-offer-${fix}`).getByRole("checkbox")).toHaveAttribute("aria-checked", "true");
  await expect(card.getByTestId("rule-offer-block-public")).toContainText("-sample-a-");
  await page.screenshot({ path: `${shots}/s1-findings.png`, fullPage: true });

  // 3. Approve: one change at a time, then Prowler checks again.
  await card.getByTestId("rule-approve").click();
  await expect(card.getByTestId("rule-running")).toHaveAttribute("data-kind", "fix");
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-kind", "fix", { timeout: 10 * 60_000 });
  await expect(card.getByTestId("rule-done")).toHaveAttribute("data-ok", "true");
  for (const fix of FIXES) for (const row of await card.getByTestId(`rule-result-${fix}`).all()) await expect(row).toHaveAttribute("data-status", "fixed");
  await expect(card.getByTestId("rule-result-block-public")).toContainText("AWS shows it as on");
  for (const fix of FIXES) await expect(card.getByTestId(`rule-offer-${fix}`)).toHaveCount(0);
  await page.screenshot({ path: `${shots}/s2-fixed.png`, fullPage: true });

  // 4. The proof: each change with AWS's own read-back, and what Prowler said before and after.
  await card.getByTestId("rule-proof-open").click();
  const proof = page.getByTestId("rule-proof");
  await expect(proof.getByTestId("rule-proof-outcome")).toContainText("4 fixes on 2 resources made");
  await expect(proof.getByTestId("rule-proof-approver")).toHaveText("TEST approval by agent");
  for (const fix of FIXES) for (const row of await proof.getByTestId(`rule-proof-fix-${fix}`).all()) await expect(row).toContainText("AWS shows it");
  for (const rule of ["s3_bucket_level_public_access_block", "s3_bucket_secure_transport_policy", "s3_bucket_object_versioning"]) {
    const rows = proof.locator(`[data-testid="rule-proof-row"][data-rule="${rule}"][data-picked="true"]`);
    expect(await rows.count()).toBeGreaterThanOrEqual(1);
    for (const row of await rows.all()) await expect(row).toHaveAttribute("data-after", "PASS");
  }
  writeFileSync(`${shots}/s3-page.json`, JSON.stringify({ changes: 4 }));
  await page.screenshot({ path: `${shots}/s3-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/s3-proof.pdf`);

  // 5. After a reload, from the log on disk: the Audit lines and the same proof.
  await page.reload();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("🔧 Rule fixes approved").first()).toBeVisible();
  await page.getByTestId("rule-proof-from-audit").first().click();
  await expect(page.getByTestId("rule-proof-outcome")).toContainText("4 fixes on 2 resources made");
});
