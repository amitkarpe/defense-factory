import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";

// Container images in the lab (Goal 12, Issue #27). Runs only when asked: DF_E2E_CONTAINERS=1, with the bridge up, docker on this Mac, and the two sample images
// planted (lab/lab.sh containers plant). The Approve is pressed by an agent: a TEST approval. lab/e2e.sh reads ECR back before and after, without the bridge.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.skip(!process.env.DF_E2E_CONTAINERS, "lab only: set DF_E2E_CONTAINERS=1");

test("lab: container images. Trivy finds the old image; one Approve rebuilds it on the newest base; Trivy and the Amazon Linux advisories agree; proof and audit", async ({ page }) => {
  test.setTimeout(30 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("containers");

  // 1. One click: Trivy (a throwaway docker container) scans the two sample images. Nothing is changed.
  await card.getByTestId("container-check").click();
  await expect(card.getByTestId("container-check")).toBeEnabled({ timeout: 15 * 60_000 }); // the new check is over (an older result may already be on the card)
  await expect(card.getByTestId("container-image")).toHaveCount(2, { timeout: 15 * 60_000 });
  const old = card.locator('[data-testid="container-image"][data-tag="a-old"]');
  await expect(old).toHaveAttribute("data-scanned", "true");
  await expect(old).toHaveAttribute("data-total", /^[1-9]\d*$/);
  await expect(card.locator('[data-testid="container-image"][data-tag="b-current"]')).toHaveAttribute("data-total", "0");
  await expect(card.getByTestId("container-summary")).toContainText("not an all-clear");
  await page.screenshot({ path: `${shots}/c1-found.png`, fullPage: true });

  // 2. One offer: only the old image. Approve: one image, a new tag, then Trivy and the advisories look again.
  await expect(card.getByTestId("container-approve")).toContainText("rebuild 1 image");
  await card.getByTestId("container-approve").click();
  await expect(card.getByTestId("container-running")).toBeVisible();
  await expect(card.getByTestId("container-done")).toBeVisible({ timeout: 20 * 60_000 });
  await expect(card.getByTestId("container-done")).toHaveAttribute("data-ok", "true");
  await expect(card.getByTestId("container-result")).toHaveAttribute("data-status", "rebuilt");
  await expect(card.getByTestId("container-image")).toHaveCount(3, { timeout: 15 * 60_000 });
  await expect(card.getByTestId("container-approve")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/c2-rebuilt.png`, fullPage: true });

  // 3. The proof: every library that had a finding is fixed in both sources, the base is the newest, and the old tag is still there.
  const proof = card.getByTestId("container-proof");
  await expect(proof.getByTestId("container-proof-approver")).toHaveText("TEST approval by agent");
  const rows = proof.getByTestId("container-proof-row");
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  for (const row of await rows.all()) await expect(row).toHaveAttribute("data-state", "fixed");
  await expect(proof.getByTestId("container-proof-outcome")).toContainText("all " + n + " libraries");
  writeFileSync(`${shots}/c3-page.json`, JSON.stringify({ libraries: n }));
  await page.screenshot({ path: `${shots}/c3-proof.png`, fullPage: true });

  // 4. After a reload, from the log on disk: the last proof is still on the card and the Audit has the line.
  await page.reload();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("containers").getByTestId("container-proof-row")).toHaveCount(n);
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("📦 Container rebuilds approved").first()).toBeVisible();
});
