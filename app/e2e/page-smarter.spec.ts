import { expect, test } from "@playwright/test";

// Goal 14: small page features. They need no AWS: the page runs on sample data.
async function sampleReview(page: import("@playwright/test").Page) {
  await page.route("**/api/**", (route) => route.abort()); // behave as if the bridge is off
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("review")).toHaveText(/servers need a fix/);
}

test("the why switch: hidden by default, always open when on, remembered after a reload", async ({ page }) => {
  await sampleReview(page);
  await expect(page.getByRole("button", { name: "Why?" }).first()).toBeVisible();
  await expect(page.getByText(/^Servers: /)).toHaveCount(0);
  await page.getByTestId("always-why").check();
  await expect(page.getByRole("button", { name: "Why?" })).toHaveCount(0);
  await expect(page.getByText(/^Servers: /).first()).toBeVisible();
  await page.screenshot({ path: "../.e2e-results/g14-why-on.png" });
  await page.reload();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("always-why")).toBeChecked();
  await expect(page.getByText(/^Servers: /).first()).toBeVisible();
  await page.getByTestId("always-why").uncheck();
  await expect(page.getByRole("button", { name: "Why?" }).first()).toBeVisible();
  await expect(page.getByText(/^Servers: /)).toHaveCount(0);
});

test("the Audit filter: by kind and by person, newest 25 first, Show more adds 25", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  const lines = Array.from({ length: 60 }, (_, i) => ({
    id: `2026-11-01T00:${String(i).padStart(2, "0")}:00.000Z-t${i}`, at: `2026-11-01T00:${String(i).padStart(2, "0")}:00Z`, mode: "MOCK",
    who: i % 3 === 0 ? "Ana" : "Ben", kind: i % 2 === 0 ? "patch-scan" : "cost-check", what: `Sample line ${i}`, outcome: "ok",
  })).reverse(); // newest first, like the log
  await page.addInitScript((l) => { try { if (!localStorage.getItem("seeded")) { localStorage.setItem("defense-factory.ledger.v1", JSON.stringify(l)); localStorage.setItem("seeded", "1"); } } catch { /* blocked */ } }, lines);
  await page.goto("/");
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByTestId("audit-line")).toHaveCount(25);
  await page.getByTestId("audit-more").click();
  await expect(page.getByTestId("audit-line")).toHaveCount(50);
  await page.getByTestId("audit-more").click();
  await expect(page.getByTestId("audit-line")).toHaveCount(60);
  await expect(page.getByTestId("audit-more")).toHaveCount(0);
  await page.getByTestId("audit-kind").selectOption("cost-check");
  await expect(page.getByTestId("audit-line")).toHaveCount(25); // 30 lines of this kind, back to the first page
  await page.getByTestId("audit-who").selectOption("Ana");
  await expect(page.getByTestId("audit-line")).toHaveCount(10); // cost-check is odd i; Ana is i % 3 === 0 -> i = 3, 9, ... 57 = 10 lines
  // A line's full label matches the lines only, never a filter option (the lab specs count lines this way).
  await expect(page.getByText("💰 Cost check")).toHaveCount(10);
  await page.screenshot({ path: "../.e2e-results/g14-audit-filter.png" });
  await page.getByTestId("audit-kind").selectOption("patch-scan");
  await page.getByTestId("audit-who").selectOption("Ben");
  await page.getByTestId("audit-kind").selectOption("cost-check");
  await expect(page.getByTestId("audit-line")).toHaveCount(20);
  await page.getByTestId("audit-kind").selectOption("");
  await page.getByTestId("audit-who").selectOption("");
  await expect(page.getByTestId("audit-line")).toHaveCount(25);
});

test("the agent sidebar: watch only; on sample data it says the agent does not run; in the lab it shows each step live", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByTestId("agent-open").click();
  await expect(page.getByTestId("agent-off")).toContainText("the AI agent does not run");
  await expect(page.getByTestId("agent-sidebar").getByRole("textbox")).toHaveCount(0); // no chat box
  await page.getByTestId("agent-sidebar").getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("agent-sidebar")).toHaveCount(0);

  // A bridge that answers, and an agent feed with one finished step and one running step (AG-UI-shaped events).
  const ev = (seq: number, e: object) => `id: ${seq}\ndata: ${JSON.stringify({ threadId: "t1", ...e })}\n\n`;
  const now = Date.now();
  const feed = ev(1, { type: "RUN_STARTED", runId: "r1", timestamp: now - 9000, what: "vendor-notice.txt" })
    + ev(2, { type: "STEP_STARTED", runId: "r1", timestamp: now - 9000, stepName: "EXTRACT" })
    + ev(3, { type: "STEP_FINISHED", runId: "r1", timestamp: now - 5000, stepName: "EXTRACT" })
    + ev(4, { type: "CUSTOM", runId: "r1", timestamp: now - 5000, name: "usage", value: { tokensIn: 1200, tokensOut: 300, cost: "about USD 0.0015" } })
    + ev(5, { type: "CUSTOM", runId: "r1", timestamp: now - 5000, name: "rows", value: { found: 3, dropped: 0 } })
    + ev(6, { type: "RUN_FINISHED", runId: "r1", timestamp: now - 5000 })
    + ev(7, { type: "RUN_STARTED", runId: "r2", timestamp: now - 1000, what: "vendor-notice.txt" })
    + ev(8, { type: "STEP_STARTED", runId: "r2", timestamp: now - 1000, stepName: "COMPARE" });
  await page.unroute("**/api/**");
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/agent/events") return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: feed });
    const body: Record<string, unknown> = {
      "/api/health": { ok: true, approval: "TEST", approver: "test-agent", region: "lab" },
      "/api/servers": { servers: [] }, "/api/ledger": { entries: [] }, "/api/people": { file: false, people: [], problems: [] },
    };
    return path in body ? route.fulfill({ json: body[path] }) : route.abort();
  });
  await page.reload();
  await page.getByTestId("mode-switch").click();
  await page.getByTestId("lab-yes").click();
  await page.getByTestId("agent-open").click();
  const steps = page.getByTestId("agent-step");
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(0)).toHaveAttribute("data-state", "running");
  await expect(steps.nth(0)).toContainText("Comparing with earlier notices in memory");
  await expect(steps.nth(1)).toHaveAttribute("data-state", "done");
  await expect(steps.nth(1)).toContainText("3 rows found. 1,200 tokens in, 300 out, about USD 0.0015. 4 s");
  await page.screenshot({ path: "../.e2e-results/g14-agent-sidebar.png" });
});
