import { expect, test } from "@playwright/test";
import { savePdf } from "./helpers.ts";
import { STACK } from "./lab-names.ts";

// Cost and tidy-up in the lab (Goal 10). Runs only when asked: DF_E2E_COSTS=1, with the bridge up and two planted leftovers of this
// project (lab/lab.sh leftovers plant): one disk that no server uses, and one snapshot that no image uses. The Approve is a TEST approval.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.skip(!process.env.DF_E2E_COSTS, "lab only: set DF_E2E_COSTS=1");

test("lab: cost and tidy-up. The page shows what costs money for nothing; one Approve deletes our own leftovers; AWS read back; proof and audit", async ({ page }) => {
  test.setTimeout(15 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("costs");
  await expect(card.getByTestId("cost-summary")).toHaveText("No cost check yet.", { timeout: 60_000 });
  await expect(card.getByTestId("cost-due")).toHaveAttribute("data-overdue", "true");
  await expect(card.getByTestId("cost-approve")).toHaveCount(0);

  // 1. One click reads the lab account. It changes nothing.
  await card.getByTestId("cost-check").click();
  const summary = card.getByTestId("cost-summary");
  await expect(summary).toHaveAttribute("data-mine", "2", { timeout: 60_000 });
  await expect(summary).toContainText("2 leftovers of this project can be deleted here: USD 0.15 a month."); // 1 GiB disk (0.096, shown as 0.10) and 1 GiB snapshot (0.05)
  await expect(card.locator('[data-testid="cost-mine"][data-kind="disk"]')).toHaveAttribute("data-name", `${STACK}-leftover-disk`);
  await expect(card.locator('[data-testid="cost-mine"][data-kind="snapshot"]')).toHaveAttribute("data-name", `${STACK}-leftover-snapshot`);
  // Other work: a list, in dollars, with no button. The stopped server of other work is on it.
  await expect(card.locator('[data-testid="cost-other"][data-kind="stopped-server"]').first()).toBeVisible();
  await expect(card.getByTestId("cost-others").getByRole("button")).toHaveCount(0);
  await expect(card.getByTestId("cost-others").getByRole("checkbox")).toHaveCount(0);
  await expect(card.getByTestId("cost-gaps")).toContainText("snapshots");
  await expect(card.getByTestId("cost-due")).toHaveAttribute("data-overdue", "false");
  await page.screenshot({ path: `${shots}/c1-checked.png`, fullPage: true });

  // 2. Approve: this project's two leftovers are deleted, one at a time. Then AWS is read back.
  await expect(card.getByTestId("cost-approve")).toHaveText("✅ Approve: delete 2 leftovers, save USD 0.15 a month");
  await card.getByTestId("cost-approve").click();
  await expect(card.getByTestId("cost-done")).toHaveAttribute("data-ok", "true", { timeout: 5 * 60_000 });
  await expect(card.getByTestId("cost-done")).toContainText("2 leftovers deleted. AWS read back: all of them are gone. Saves up to USD 0.15 a month.");
  for (const row of await card.getByTestId("cost-result").all()) await expect(row).toHaveAttribute("data-status", "deleted");
  await expect(summary).toHaveAttribute("data-mine", "0");
  await expect(card.getByTestId("cost-mine-clean")).toBeVisible();
  await expect(card.getByTestId("cost-approve")).toHaveCount(0);
  await expect(card.locator('[data-testid="cost-other"][data-kind="stopped-server"]').first()).toBeVisible(); // other work is still there
  await page.screenshot({ path: `${shots}/c2-tidied.png`, fullPage: true });

  // 3. The proof: what was deleted, the money saved, who approved.
  await card.getByTestId("cost-proof-open").click();
  const proof = page.getByTestId("cost-proof");
  await expect(proof.getByTestId("cost-proof-outcome")).toContainText("2 leftovers deleted. AWS read back: all of them are gone.");
  await expect(proof.getByTestId("cost-proof-saved")).toHaveAttribute("data-saved", "0.15");
  await expect(proof.getByTestId("cost-proof-approver")).toHaveText("TEST approval by agent");
  await expect(proof).toContainText("Not a human approval");
  await expect(proof.getByTestId("cost-proof-row")).toHaveCount(2);
  await page.screenshot({ path: `${shots}/c3-proof.png`, fullPage: true });
  await savePdf(page, `${shots}/tidy-proof.pdf`);

  // 4. After a reload, from the log on disk: the Audit lines and the same proof; the rhythm on the card.
  await page.reload();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("💰 Cost check").first()).toBeVisible();
  await expect(page.getByText("🧹 Tidy-up approved").first()).toBeVisible();
  await page.screenshot({ path: `${shots}/c4-audit.png`, fullPage: true });
  await page.getByTestId("cost-proof-from-audit").first().click();
  await expect(page.getByTestId("cost-proof-outcome")).toContainText("2 leftovers deleted");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(card.getByTestId("cost-last")).not.toHaveText("None yet", { timeout: 60_000 });
  await expect(card.getByTestId("cost-last-proof")).toBeVisible();
});
