import { expect, test, type Page } from "@playwright/test";
import { server } from "./lab-names.ts";
import { dropUntilScannerReady, savePdf } from "./helpers.ts";

// The loop, more exact (Goal 17), on four lab servers. Runs only when asked: DF_E2E_LOOP=batches | gone | restart,
// with lab servers a to d (lab/lab.sh servers 4) and the bridge started with DF_APPROVER=test-agent.
// lab/e2e.sh runs the three parts one after the other, and plants the faults between them:
//   batches   no fault. A bind fix on four servers runs in three batches; each batch passes its health check.
//   gone      lab/lab.sh fault b unhealthy; lab/lab.sh fault b gone wget. A wget fix stops after the second batch;
//             the package roll-back fails because the earlier version is gone; the snapshot takes the server back.
//   restart   lab/lab.sh fault c unhealthy. A kernel fix restarts server c; it is not healthy after it;
//             the snapshot takes the server back to the earlier kernel.
const part = process.env.DF_E2E_LOOP ?? "";
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const A = server("a"), B = server("b"), C = server("c"), D = server("d");

async function open(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
  await expect(page.getByTestId("lab-servers")).toContainText("4 lab servers online", { timeout: 60_000 });
}

async function rollBack(page: Page): Promise<void> {
  await page.getByTestId("roll-back").click();
  await page.getByRole("button", { name: "Yes, roll back" }).click();
}

test.describe("lab: batches and learned timing", () => {
  test.skip(part !== "batches", "lab only: set DF_E2E_LOOP=batches");

  test("a fix on four servers runs in three batches, each with a health check; the scanner's timing is learned from the log", async ({ page }) => {
    test.setTimeout(60 * 60_000);
    await open(page);

    // 1. The timing of the scanner, learned from the earlier fixes in the log.
    await page.getByRole("tab", { name: "Operations" }).click();
    const timing = page.getByTestId("earned").locator('[data-testid="earned-type"][data-type="package"]').getByTestId("earned-timing");
    await expect(timing).toContainText("Scanner timing, learned: the scanner usually agrees", { timeout: 60_000 });
    await timing.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${shots}/l1-learned-timing.png`, fullPage: true });

    // 2. One notice, four servers. The page says how the fix will run.
    await page.getByRole("tab", { name: "Security" }).click();
    await dropUntilScannerReady(page, "../lab/scenarios/loop-batches-notice.csv");
    await expect(page.getByRole("heading", { name: "4 servers need a fix" })).toBeVisible();
    await page.getByRole("button", { name: /^Approve fix/ }).click();
    await expect(page.getByText("4 servers in 3 batches: the first server alone, then 2 servers, then 1 server, with a health check after each batch")).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: `${shots}/l2-running-in-batches.png`, fullPage: true });
    await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 30 * 60_000 });
    await expect(page.getByText("4 of 4 servers are on the safe version.")).toBeVisible();

    // 3. The proof lists the batches: the first server alone, then two, then the last one. Each passed its health check.
    await page.getByRole("button", { name: "Open the proof page" }).click();
    await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
    const batches = page.getByTestId("proof-batches").getByTestId("proof-batch");
    await expect(batches).toHaveCount(3);
    await expect(batches.nth(0)).toContainText(`${A}: ✅ Fixed, healthy.`);
    await expect(batches.nth(1)).toContainText(`${B}, ${C}: ✅ Fixed, healthy.`);
    await expect(batches.nth(2)).toContainText(`${D}: ✅ Fixed, healthy.`);
    await expect(page.getByText("4 of 4 servers fixed and checked again.")).toBeVisible();
    await page.screenshot({ path: `${shots}/l3-proof-batches.png`, fullPage: true });

    // 4. The scanner agrees. The proof shows the measured time next to what is usual for this type of fix.
    const line = page.getByTestId("scanner");
    await expect(line).toContainText(/The scanner agrees, (\d+ seconds|about \d+ minutes) after the fix\./, { timeout: 45 * 60_000 });
    await expect(line).toContainText("Usual for this type of fix:");
    await page.screenshot({ path: `${shots}/l4-scanner-usual.png`, fullPage: true });
    await savePdf(page, `${shots}/loop-proof.pdf`);
  });
});

test.describe("lab: health stop, the earlier version is gone, snapshot", () => {
  test.skip(part !== "gone", "lab only: set DF_E2E_LOOP=gone");

  test("a server is not healthy after its fix: the run stops; the package roll-back fails; the snapshot takes the server back", async ({ page }) => {
    test.setTimeout(60 * 60_000);
    await open(page);
    await dropUntilScannerReady(page, "../lab/scenarios/loop-gone-notice.csv");
    await expect(page.getByRole("heading", { name: "4 servers need a fix" })).toBeVisible();
    await page.getByRole("button", { name: /^Approve fix/ }).click();

    // 1. Batch 1 (server a) is healthy. In batch 2 the fix works on b and c, but b is not healthy after it. Server d is not touched.
    await expect(page.getByRole("heading", { name: "Stopped. Not everything was fixed" })).toBeVisible({ timeout: 30 * 60_000 });
    await expect(page.getByText("A server was not healthy after the fix.")).toBeVisible();
    const state = page.getByTestId("partial-state");
    await expect(state.getByTestId("health-stop")).toContainText(`${B}: A service failed after the fix: df-planted-fault.service.`);
    await expect(state).toContainText(`${D}: not touched.`);
    await expect(state.getByTestId("roll-back-offer")).toContainText(`${B}: wget back to `);
    await page.screenshot({ path: `${shots}/l5-health-stop.png`, fullPage: true });

    // 2. The package roll-back runs once and fails: the earlier version cannot be installed again. The page then offers the snapshot.
    await rollBack(page);
    const failed = state.locator('[data-testid="roll-back-result"][data-how="undo"]');
    await expect(failed).toContainText("the server cannot get the earlier version any more. It was not tried again.", { timeout: 15 * 60_000 });
    const offer = state.getByTestId("roll-back-offer");
    await expect(offer).toContainText(`${B}: the whole server back to the disk snapshot taken before the fix`, { timeout: 60_000 });
    await expect(offer).toContainText("the server restarts once");
    await page.screenshot({ path: `${shots}/l6-undo-failed-snapshot-offered.png`, fullPage: true });

    // 3. The snapshot roll-back: the server goes back, restarts once, and the earlier version is read back.
    await rollBack(page);
    const back = state.locator('[data-testid="roll-back-result"][data-how="snapshot"]');
    await expect(back).toContainText("The server went back to the snapshot taken before the fix, and restarted once. Checked: wget is", { timeout: 25 * 60_000 });
    await expect(state).toContainText("↩️ wget: rolled back to");
    await expect(page.getByTestId("roll-back")).toHaveCount(0);
    // Validation #75: the result screen and "Still open" follow the roll-back. b is open again with its CVE, next to d.
    await expect(page.getByText("2 of 4 servers are on the safe version.")).toBeVisible();
    await expect(page.getByText(`${B}: wget. Rolled back: `)).toBeVisible();
    await expect(page.getByText(`${D}: wget.`)).toBeVisible();
    await page.screenshot({ path: `${shots}/l7-back-to-snapshot.png`, fullPage: true });

    // 4. Audit: the batches on the proof say where the run stopped.
    await page.getByRole("tab", { name: "Audit" }).click();
    await expect(page.getByText("↩️ Roll-back approved").first()).toBeVisible();
    await page.getByRole("button", { name: "Open proof" }).first().click();
    const batches = page.getByTestId("proof-batches").getByTestId("proof-batch");
    await expect(batches).toHaveCount(3);
    await expect(batches.nth(0)).toHaveAttribute("data-state", "healthy");
    await expect(batches.nth(1)).toHaveAttribute("data-state", "unhealthy");
    // Validation #75: only b is "not healthy"; c passed its health check.
    await expect(batches.nth(1).getByTestId("proof-batch-line").nth(0)).toContainText(`${B}: ⚠️ Fixed, but not healthy.`);
    await expect(batches.nth(1).getByTestId("proof-batch-line").nth(1)).toContainText(`${C}: ✅ Fixed, healthy.`);
    await expect(batches.nth(2)).toHaveAttribute("data-state", "not-started");
    await page.screenshot({ path: `${shots}/l8-proof-stopped.png`, fullPage: true });
  });
});

test.describe("lab: a restart fix goes back to the snapshot", () => {
  test.skip(part !== "restart", "lab only: set DF_E2E_LOOP=restart");

  test("a kernel fix restarts a server; it is not healthy after it; the snapshot takes it back to the earlier kernel", async ({ page }) => {
    test.setTimeout(60 * 60_000);
    await open(page);
    await dropUntilScannerReady(page, "../lab/scenarios/loop-restart-notice.csv");
    await expect(page.getByRole("heading", { name: /servers need a fix/ })).toBeVisible();
    await page.getByRole("button", { name: "None" }).click();
    await page.getByRole("checkbox", { name: /Include kernel / }).click();
    await page.getByRole("button", { name: /^Approve fix/ }).click();

    // 1. Server c has the new kernel and restarted, but one service failed after it. The run stops; server d is not touched.
    await expect(page.getByRole("heading", { name: "Stopped. Not everything was fixed" })).toBeVisible({ timeout: 40 * 60_000 });
    const state = page.getByTestId("partial-state");
    await expect(state.getByTestId("health-stop")).toContainText(`${C}: A service failed after the fix: df-planted-fault.service.`);
    await expect(state).toContainText(`${D}: not touched.`);
    // A restart fix has no package roll-back. The offer is the snapshot.
    const offer = state.getByTestId("roll-back-offer");
    await expect(offer).toContainText(`${C}: the whole server back to the disk snapshot taken before the fix (kernel back to `);
    await page.screenshot({ path: `${shots}/l9-restart-not-healthy.png`, fullPage: true });

    // 2. Back to the snapshot: the earlier kernel is read back from the server.
    await rollBack(page);
    const back = state.locator('[data-testid="roll-back-result"][data-how="snapshot"]');
    await expect(back).toContainText("The server went back to the snapshot taken before the fix, and restarted once. Checked: kernel is", { timeout: 25 * 60_000 });
    await expect(state).toContainText("↩️ kernel: rolled back to");
    await expect(page.getByTestId("roll-back")).toHaveCount(0);
    await page.screenshot({ path: `${shots}/l10-restart-rolled-back.png`, fullPage: true });
  });
});
