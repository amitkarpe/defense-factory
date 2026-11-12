import { expect, test, type Page } from "@playwright/test";

// The five Operations cards on sample data (Issue #77): invented servers, no bridge, no AWS.
// Each test is a short story: prepare, approve, proof, and the Audit line. A job in the sample takes about 5 seconds.
const WAIT = { timeout: 30_000 };

async function open(page: Page) {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("ops-sample")).toContainText("Sample data. Nothing real runs.");
}

async function patchEverything(page: Page) {
  await expect(page.getByTestId("patch-summary")).toContainText("miss");
  await page.getByTestId("patch-approve").click();
  await expect(page.getByTestId("patch-done")).toBeVisible(WAIT);
}

test("sample data: weekly patching scans, installs, and keeps a proof", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("patching");
  await expect(card.getByText("Sample", { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId("patch-server-sample-server-a")).toHaveAttribute("data-missing", "10");
  await expect(page.getByTestId("patch-server-sample-server-b")).toHaveAttribute("data-missing", "8");
  await expect(page.getByTestId("patch-schedule")).toContainText("every Monday at 10:00 SGT");
  await page.getByTestId("patch-approve").click();
  await expect(page.getByTestId("patch-running")).toBeVisible();
  await expect(page.getByTestId("patch-done")).toContainText("Installed and read back on 2 servers", WAIT);
  await expect(page.getByTestId("patch-server-sample-server-a")).toHaveAttribute("data-missing", "0");
  await expect(page.getByTestId("patch-server-sample-server-a")).toHaveAttribute("data-pending", "6"); // no restart was asked for
  await page.getByTestId("patch-proof-open").click();
  await expect(page.getByTestId("patch-proof")).toContainText("Sample");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("patch-proof-from-audit")).toBeVisible();
});

test("sample data: the monthly image waits for patching, then makes, replaces, and rolls back", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("image-cannot-make")).toContainText("Do the weekly patching first");
  await patchEverything(page);
  await expect(page.getByTestId("image-cannot-make")).toHaveCount(0, WAIT);
  await page.getByTestId("image-make").click();
  await expect(page.getByTestId("image-done")).toContainText("is ready", WAIT);
  await expect(page.getByTestId("image-item")).toHaveCount(1);
  await page.getByTestId("image-approve").click();
  await expect(page.getByTestId("image-done")).toContainText("Replaced and checked 2 servers", WAIT);
  await expect(page.getByTestId("image-server-sample-server-a")).toHaveAttribute("data-newest", "true");
  await page.getByTestId("image-proof-open").click();
  await expect(page.getByTestId("image-proof")).toHaveAttribute("data-kind", "replace");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByTestId("image-rollback").click();
  await expect(page.getByTestId("image-done")).toContainText("Rolled back and checked 2 servers", WAIT);
  await expect(page.getByTestId("image-server-sample-server-a")).toHaveAttribute("data-newest", "false");
});

test("sample data: rule checks find, fix this project's own resources, and prove it", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("rule-summary")).toHaveText("No rule check yet.");
  await page.getByTestId("rule-check").click();
  await expect(page.getByTestId("rule-summary")).toHaveAttribute("data-fail", "21", WAIT);
  await expect(page.getByTestId("rule-offer-close-inbound")).toBeVisible();
  await expect(page.getByTestId("rule-person-item")).toHaveCount(1);
  // Cycle 8 (F7): sample data says "sample", never "lab account" or "Prowler".
  await expect(page.getByTestId("rule-summary")).toContainText("in the sample account");
  await expect(page.getByTestId("rules")).not.toContainText("lab account");
  // Cycle 8 (F4): one count for one approval: 6 changes on 4 resources (the bucket versioning is on two buckets).
  await expect(page.getByTestId("rule-approve")).toContainText("Approve: 6 fixes on 4 resources");
  await page.getByTestId("rule-approve").click();
  await expect(page.getByTestId("rule-done")).toHaveAttribute("data-ok", "true", WAIT);
  await expect(page.getByTestId("rule-done")).toContainText("6 fixes on 4 resources made (sample). Checked again:");
  await page.getByTestId("rule-proof-open").click();
  await expect(page.getByText("Sample", { exact: true }).first()).toBeVisible();
  // Sample data: no line says that Prowler checked it (Issue #77).
  await expect(page.getByTestId("rule-proof-outcome")).not.toContainText("Prowler");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("rule-proof-from-audit")).toBeVisible();
  // Cycle 8 (F3, F4, F7): the Audit line has the same count, plain labels (no fix names) and the limit of the HTTPS-only fix; no "lab account".
  const line = page.getByText("Rule fixes on this project's resources, 6 fixes on 4 resources").first();
  await expect(line).toContainText("turn on block public access for the bucket");
  await expect(line).toContainText("S3 cannot add a policy only when there is none");
  await expect(line).not.toContainText("block-public");
  await expect(page.getByText("in the lab account")).toHaveCount(0);
});

test("sample data: cost check lists leftovers in dollars, and the tidy-up deletes only this project's own", async ({ page }) => {
  await open(page);
  await page.getByTestId("cost-check").click();
  await expect(page.getByTestId("cost-mine")).toHaveCount(2);
  await expect(page.getByTestId("cost-other").first()).toBeVisible();
  await page.getByTestId("cost-approve").click();
  await expect(page.getByTestId("cost-done")).toHaveAttribute("data-ok", "true", WAIT);
  await expect(page.getByTestId("cost-done")).toContainText("2 leftovers deleted (sample). Read back: all of them are gone.");
  await expect(page.getByTestId("cost-mine-clean")).toBeVisible();
  await expect(page.getByTestId("cost-other").first()).toBeVisible(); // the rest is untouched
  await page.getByTestId("cost-proof-open").click();
  // Sample data: the headline does not say that AWS was read back, next to "The read-back is invented" (Issue #77).
  await expect(page.getByTestId("cost-proof-outcome")).toHaveText(/^2 leftovers deleted \(sample\)\. Read back: all of them are gone\./);
  await expect(page.getByTestId("cost-proof-outcome")).not.toContainText("AWS");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("cost-proof-from-audit")).toBeVisible();
});

test("sample data: earned automation promotes a clean fix type and stops it again", async ({ page }) => {
  await open(page);
  const type = page.locator('[data-testid="earned-type"][data-type="package"]');
  await expect(type).toHaveAttribute("data-state", "ready");
  await expect(page.locator('[data-testid="earned-type"][data-type="package-restart"]')).toHaveAttribute("data-state", "never");
  // Sample data: the record is invented, and no line says that a scanner confirmed anything (Issue #77).
  await expect(type.getByTestId("earned-record")).toContainText("(sample record, invented: no server was read and no scanner ran).");
  await expect(type).not.toContainText("confirmed by the scanner");
  await expect(type).not.toContainText("the scanner agreed");
  await expect(type.getByTestId("earned-timing")).toContainText("no scanner runs on sample data");
  await type.getByTestId("earned-promote").click();
  // As in the lab: the ops engineer does not promote. The page says why; the sample manager promotes (Issue #77).
  await expect(page.getByTestId("earned-why-manager")).toContainText("Only a manager can promote a fix type");
  await expect(page.getByTestId("earned-promote-yes")).toHaveText("⭐ Manager promotes this fix type");
  await page.getByTestId("earned-promote-yes").click();
  await expect(type).toHaveAttribute("data-state", "promoted");
  await expect(type.getByTestId("earned-promoted")).toContainText("by Manager.");
  await expect(type.getByTestId("earned-promoted")).not.toContainText("ops engineer");
  await type.getByTestId("earned-stop").click();
  await page.getByTestId("earned-stop-yes").click();
  await expect(type).toHaveAttribute("data-state", "ready");
  await expect(type.getByTestId("earned-demoted")).toBeVisible();
});

// Validation #91/5 follow-up (manager, 12 Nov 2026): on sample data nothing starts by itself, so no text on the card may say that a promoted type does.
test("sample data: no text on the Earned automation card claims that a promoted fix type runs by itself", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("earned");
  const type = page.locator('[data-testid="earned-type"][data-type="package"]');
  const claim = /with no Approve|nobody presses|by itself|starts? when|started with no|runs? by itself/i;
  // A sentence that claims it must say that it is the lab (or says that sample data does not).
  const bad = async () => (await card.innerText()).split(/(?<=[.!?])\s+|\n+/).filter((t) => claim.test(t) && !/in the lab|on sample data/i.test(t));
  expect(await bad()).toEqual([]); // before a promotion
  await type.getByTestId("earned-promote").click();
  await expect(page.getByTestId("earned-confirm")).toContainText("you still press Approve");
  expect(await bad()).toEqual([]); // the question
  await page.getByTestId("earned-promote-yes").click();
  await expect(type).toHaveAttribute("data-state", "promoted");
  await expect(type).toContainText("⚡ Promoted · sample: press Approve"); // the badge says what really happens
  expect(await bad()).toEqual([]); // the badge and the promoted line
  await type.getByTestId("earned-stop").click();
  expect(await bad()).toEqual([]); // the stop question
  // The Audit tab too (manager, 12 Nov 2026): the promoted line, its outcome and the kind filter say what sample data does.
  await page.getByRole("tab", { name: "Audit" }).click();
  const line = page.getByTestId("audit-line").filter({ hasText: "Fix type promoted" });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("⭐ Fix type promoted (sample: press Approve)");
  await expect(line).toContainText("On sample data you still press Approve.");
  const page$ = page.locator("main, body").first();
  const auditBad = (await page$.innerText()).split(/(?<=[.!?])\s+|\n+/).filter((t) => claim.test(t) && !/in the lab|on sample data|sample: press approve/i.test(t));
  expect(auditBad).toEqual([]);
  await expect(page.getByTestId("audit-kind").locator("option", { hasText: "Fix type promoted" })).toHaveText("Fix type promoted (sample: press Approve)");
});

test("sample data: the fleet card sets the batch size, keeps it across a reload, and the plan follows it (Goal 33)", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("fleet");
  await expect(card.getByTestId("fleet-size-2")).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByTestId("fleet-plan")).toContainText("8 servers in 5 batches: the first server alone, then 2 servers, then 2 servers, then 2 servers, then 1 server");
  await card.getByTestId("fleet-size-4").click();
  await expect(card.getByTestId("fleet-size-4")).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByTestId("fleet-plan")).toContainText("8 servers in 3 batches: the first server alone, then 4 servers, then 3 servers");
  await page.reload();
  await page.getByRole("tab", { name: "Operations" }).click();
  await expect(page.getByTestId("fleet").getByTestId("fleet-size-4")).toHaveAttribute("aria-pressed", "true");
});

test("sample data: a restart install is refused while the restart window is closed, and a reason starts it and is recorded (Goal 33)", async ({ page }) => {
  await open(page);
  const card = page.getByTestId("fleet");
  // A window that does not include now (Singapore time, UTC+8): it starts 2 hours ahead and lasts 2 hours.
  const hour = new Date(Date.now() + 8 * 3_600_000).getUTCHours();
  await card.getByTestId("fleet-window-start").selectOption(String((hour + 2) % 24));
  await card.getByTestId("fleet-window-end").selectOption(String((hour + 4) % 24));
  await card.getByTestId("fleet-window-set").click();
  await expect(card.getByTestId("fleet-window-state")).toContainText("Closed now");
  // Weekly patching with "Restart the servers after the install" is a restart fix: it waits for the window.
  await expect(page.getByTestId("patch-summary")).toContainText("miss");
  await page.getByLabel("Restart the servers after the install").check();
  await page.getByTestId("patch-approve").click();
  await expect(page.getByTestId("patch-problem")).toContainText("the restart window is closed");
  // Without a reason, the button stays off; with one, the install starts.
  await expect(page.getByTestId("window-start-now")).toBeDisabled();
  await page.getByTestId("window-reason").fill("Customer asked for the fix now");
  await page.getByTestId("window-start-now").click();
  await expect(page.getByTestId("patch-done")).toBeVisible(WAIT);
  await page.getByRole("tab", { name: "Audit" }).click();
  const line = page.getByTestId("audit-line").filter({ hasText: "Restart outside the window" });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("Customer asked for the fix now");
});
