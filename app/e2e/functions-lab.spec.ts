import { expect, test } from "@playwright/test";

// Lambda functions in the lab (Goal 13, Issue #28). Runs only when asked: DF_E2E_FUNCTIONS=1, with the bridge up, docker on this Mac, and the two sample
// functions planted (lab/lab.sh functions plant). The Approve is pressed by an agent: a TEST approval. lab/e2e.sh reads Lambda back before and after, without the bridge.
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.skip(!process.env.DF_E2E_FUNCTIONS, "lab only: set DF_E2E_FUNCTIONS=1");

test("lab: functions. Trivy and OSV find the old library, the date table finds the old runtime; one Approve fixes both; both sources agree and the function says its own versions", async ({ page }) => {
  test.setTimeout(20 * 60_000);
  await page.goto("/");
  await expect(page.getByTestId("mode")).toContainText("Lab");
  await page.getByRole("tab", { name: "Operations" }).click();
  const card = page.getByTestId("functions");

  // 1. One click: the lab's own functions are read, their code is downloaded and scanned. Nothing is changed.
  await card.getByTestId("function-check").click();
  await expect(card.getByTestId("function-check")).toBeEnabled({ timeout: 10 * 60_000 }); // the new check is over (an older result may already be on the card)
  await expect(card.getByTestId("function-item")).toHaveCount(2);
  const lib = card.locator('[data-testid="function-item"][data-name$="-fn-old-library"]');
  const rt = card.locator('[data-testid="function-item"][data-name$="-fn-old-runtime"]');
  await expect(lib).toHaveAttribute("data-scanned", "true");
  await expect(lib).toHaveAttribute("data-libs", "1");
  await expect(lib.getByTestId("function-lib")).toContainText("urllib3");
  await expect(rt).toHaveAttribute("data-status", "deprecated");
  await expect(card.getByTestId("function-summary")).toContainText("other functions are not touched here");
  await page.screenshot({ path: `${shots}/f1-found.png`, fullPage: true });

  // 2. One offer for both. Approve, then AWS is read back, the function runs, and the new code is scanned and checked with OSV.
  await expect(card.getByTestId("function-approve")).toContainText("fix 2 functions");
  await card.getByTestId("function-approve").click();
  await expect(card.getByTestId("function-done")).toBeVisible({ timeout: Number(process.env.DF_E2E_FN_WAIT ?? 10 * 60_000) });
  await expect(card.getByTestId("function-done")).toHaveAttribute("data-ok", "true");
  await expect(card.getByTestId("function-approve")).toHaveCount(0);
  await page.screenshot({ path: `${shots}/f2-fixed.png`, fullPage: true });

  // 3. The proof: the runtime is fixed (AWS and the function agree), the library is at or above the fixed version in both sources.
  const proof = card.getByTestId("function-proof");
  await expect(proof.getByTestId("function-proof-approver")).toHaveText("TEST approval by agent");
  await expect(proof.getByTestId("function-proof-runtime")).toHaveAttribute("data-state", "fixed");
  const rows = proof.getByTestId("function-proof-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-state", "fixed");
  await page.screenshot({ path: `${shots}/f3-proof.png`, fullPage: true });

  // 4. After a reload, from the log on disk: the last proof is still on the card and the Audit has the line.
  await page.reload();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("functions").getByTestId("function-proof-row")).toHaveCount(1);
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("λ Function fixes approved").last()).toBeVisible();
});
