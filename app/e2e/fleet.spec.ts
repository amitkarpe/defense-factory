import { expect, test } from "@playwright/test";
import { server } from "./lab-names.ts";
import { dropUntilScannerReady, savePdf } from "./helpers.ts";

// A bigger fleet (Goal 33, Issue #171, M5), on six lab servers a to f (lab/lab.sh servers 6). Runs only when asked: DF_E2E_FLEET=on,
// with the bridge started with DF_APPROVER=test-agent. lab/e2e.sh runs it and reads the result back from AWS.
//   1. The batch size 4: a gawk fix (no restart) runs on six servers in three batches: the first server alone, then four, then one.
//   2. A restart window that does not include now: a kernel fix (it restarts every server) is refused. A manager's reason starts it; the log keeps
//      the reason. It runs on the servers that still run an older kernel (all six on fresh servers, fewer after a full run) in batches of four after the first, each with a health check.
const on = process.env.DF_E2E_FLEET === "on";
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const [A, B, C, D, E, F] = (["a", "b", "c", "d", "e", "f"] as const).map(server);
const REASON = "Live proof of the restart window (Goal 33)";

test.describe("lab: six servers, batch size 4, restart window", () => {
  test.skip(!on, "lab only: set DF_E2E_FLEET=on");

  test("a gawk fix runs in batches of four; a kernel fix waits for the window, a reason starts it", async ({ page }) => {
    test.setTimeout(90 * 60_000);
    await page.goto("/");
    await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
    await expect(page.getByTestId("lab-servers")).toContainText("6 lab servers online", { timeout: 60_000 });

    // 1. Batch size 4, and a window that does not include now (Singapore time, UTC+8): it starts 2 hours ahead and lasts 2 hours.
    await page.getByRole("tab", { name: "Operations" }).click();
    const card = page.getByTestId("fleet");
    await card.getByTestId("fleet-size-4").click();
    await expect(card.getByTestId("fleet-size-4")).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByTestId("fleet-plan")).toContainText("8 servers in 3 batches: the first server alone, then 4 servers, then 3 servers");
    const hour = new Date(Date.now() + 8 * 3_600_000).getUTCHours();
    await card.getByTestId("fleet-window-start").selectOption(String((hour + 2) % 24));
    await card.getByTestId("fleet-window-end").selectOption(String((hour + 4) % 24));
    await card.getByTestId("fleet-window-set").click();
    await expect(card.getByTestId("fleet-window-state")).toContainText("Closed now");
    await page.screenshot({ path: `${shots}/f1-fleet-settings.png`, fullPage: true });

    // 2. A fix with no restart is not held by the window: six servers in three batches of 1, 4 and 1.
    await page.getByRole("tab", { name: "Security" }).click();
    await dropUntilScannerReady(page, "../lab/scenarios/fleet-batches-notice.csv");
    await expect(page.getByRole("heading", { name: "6 servers need a fix" })).toBeVisible();
    await page.getByRole("button", { name: /^Approve fix/ }).click();
    await expect(page.getByText("6 servers in 3 batches: the first server alone, then 4 servers, then 1 server, with a health check after each batch")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 40 * 60_000 });
    await expect(page.getByText("6 of 6 servers are on the safe version.")).toBeVisible();
    await page.getByRole("button", { name: "Open the proof page" }).click();
    const bind = page.getByTestId("proof-batches").getByTestId("proof-batch");
    await expect(bind).toHaveCount(3);
    await expect(bind.nth(0)).toContainText(`${A}: ✅ Fixed, healthy.`);
    // The page joins servers that were fixed the same way into one line: "b, c, d, e: ✅ Fixed, healthy. …".
    for (const s of [B, C, D, E]) await expect(bind.nth(1)).toContainText(s);
    await expect(bind.nth(1)).toContainText("✅ Fixed, healthy.");
    await expect(bind.nth(2)).toContainText(`${F}: ✅ Fixed, healthy.`);
    await page.screenshot({ path: `${shots}/f2-gawk-three-batches.png`, fullPage: true });

    // 3. The kernel fix restarts servers: the window is closed, so it is refused. Without a reason the button stays off.
    // From the proof page: back to the result, then "Start again" gives the drop zone.
    await page.getByRole("button", { name: "← Back" }).click({ timeout: 15_000 });
    await page.getByRole("button", { name: "Start again" }).click({ timeout: 15_000 });
    await dropUntilScannerReady(page, "../lab/scenarios/loop-restart-notice.csv");
    await expect(page.getByRole("heading", { name: /servers need a fix/ })).toBeVisible();
    await page.getByRole("button", { name: "None" }).click();
    await page.getByRole("checkbox", { name: /Include kernel / }).click();
    await page.getByRole("button", { name: /^Approve fix/ }).click();
    await expect(page.getByRole("alert")).toContainText("the restart window is closed");
    await expect(page.getByTestId("window-start-now")).toBeDisabled();
    await page.screenshot({ path: `${shots}/f3-window-closed.png`, fullPage: true });

    // 4. A manager's reason starts it. The servers that need the kernel restart in batches, each with a health check.
    await page.getByTestId("window-reason").fill(REASON);
    await page.getByTestId("window-start-now").click();
    await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 60 * 60_000 });
    await page.getByRole("button", { name: "Open the proof page" }).click();
    const kernel = page.getByTestId("proof-batches").getByTestId("proof-batch");
    // After earlier steps of a full run, some servers already run the newest kernel; only the others are in the plan: one alone, then four at a time.
    const need = Number(process.env.DF_E2E_FLEET_KERNEL_SERVERS ?? 6);
    const batches = 1 + Math.ceil((need - 1) / 4);
    await expect(kernel).toHaveCount(batches);
    for (let b = 0; b < batches; b++) await expect(kernel.nth(b)).toHaveAttribute("data-state", "healthy");
    await page.screenshot({ path: `${shots}/f4-kernel-three-batches.png`, fullPage: true });
    await savePdf(page, `${shots}/fleet-proof.pdf`);

    // 5. The log keeps the override with its reason. The settings go back to the defaults.
    await page.getByRole("button", { name: "← Back" }).click({ timeout: 15_000 });
    await page.getByRole("tab", { name: "Audit" }).click({ timeout: 15_000 });
    const line = page.getByTestId("audit-line").filter({ hasText: "Restart outside the window" });
    await expect(line).toHaveCount(1);
    await expect(line).toContainText(REASON);
    await page.getByRole("tab", { name: "Operations" }).click({ timeout: 15_000 });
    await page.getByTestId("fleet").getByTestId("fleet-window-clear").click();
    await page.getByTestId("fleet").getByTestId("fleet-size-2").click();
    await expect(page.getByTestId("fleet").getByTestId("fleet-size-2")).toHaveAttribute("aria-pressed", "true");
  });
});
