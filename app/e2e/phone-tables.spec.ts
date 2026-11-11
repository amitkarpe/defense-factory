import { expect, test, type Page } from "@playwright/test";

// Issue #66: the proof tables of Operations (patching, image, rules, costs) and the AWS record on Audit fit a phone.
// Lab data is faked at the /api layer: no AWS, no lab, no bridge.

const at = "2026-11-11T05:00:00Z", end = "2026-11-11T05:10:00Z";
const people = { approver: "test-agent", approval: "TEST", doer: "Fixed AWS calls of the bridge", reviewer: "Claude Code" };
const state = (server: string, missing: number, restartPending = 0) => ({ server, operation: "Install", at: end, missing, security: 0, installed: 3, restartPending, failed: 0 });
const image = (server: string, name: string) => ({ server, image: name, launched: at });

const patchProof = { before: [state("lab-a", 3), state("lab-b", 2)], after: [state("lab-a", 0), state("lab-b", 0, 1)], restart: false, patches: 5, startedAt: at, finishedAt: end, ...people,
  results: [{ server: "lab-a", status: "installed", note: "" }, { server: "lab-b", status: "installed", note: "" }] };
const imageProof = { kind: "replace", image: "defense-factory-2026-11", startedAt: at, finishedAt: end, ...people,
  before: [image("lab-a", "old-image")], after: [image("lab-a", "defense-factory-2026-11")],
  results: [{ server: "lab-a", from: "old-image", to: "defense-factory-2026-11", status: "replaced", note: "Checked: nothing missing." }] };
const ruleProof = { startedAt: at, finishedAt: end, ...people,
  results: [{ fix: "close-inbound", resource: "sg-lab", status: "fixed", note: "1 inbound rule removed." }],
  rows: [{ rule: "ec2_sg_open", title: "Security group is open to the world", severity: "high", resource: "sg-lab", before: "FAIL", after: "PASS", picked: true }] };
const tidyProof = { left: 0, startedAt: at, finishedAt: end, ...people,
  results: [{ kind: "volume", name: "vol-leftover", size: 8, monthly: 0.8, status: "deleted", note: "" }] };

const trail = { state: "found", writes: [{ at, name: "SendCommand", service: "ssm", detail: "defense-factory-update-packages on 2 servers" }], reads: 4, note: "AWS recorded 1 change.", readAt: end, final: true };

async function fakeLab(page: Page) {
  await page.addInitScript(() => { try { localStorage.setItem("defense-factory.mode", "lab"); } catch { /* none */ } });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const due = { at, overdue: false };
    const body: Record<string, unknown> = {
      "/api/health": { ok: true, approval: "TEST", approver: "test-agent", region: "lab" },
      "/api/servers": { servers: [] }, "/api/people": { file: false, people: [], problems: [] },
      "/api/ledger": { entries: [{ id: "e1", at, kind: "approved", mode: "LAB", approval: "TEST", who: "test-agent", what: "lab-advisory.csv", outcome: "2 of 2 servers fixed and checked", awsSession: "test-agent", trail }] },
      "/api/trail": trail,
      "/api/earned": { types: [], rule: { fixes: 3, runs: 2 }, defaultLimit: 1, maxLimit: 3 },
      "/api/patching": { servers: patchProof.after, missing: [], patches: 0, set: "", summary: "", schedule: null, due, lastProof: patchProof },
      "/api/images": { servers: [image("lab-a", "defense-factory-2026-11")], images: [], summary: "", baseName: "x", due, cannotMake: "", replace: [], old: [], rollback: [], lastProof: imageProof },
      "/api/rules": { installed: true, checked: true, due, lastProof: ruleProof },
      "/api/costs": { checked: true, due, lastProof: tidyProof },
    };
    return path in body ? route.fulfill({ json: body[path] }) : route.abort();
  });
}

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  /** Every table on the page is a stack of cards: no header, nothing cut, no sideways scroll, and each cell names its column. */
  async function cards(page: Page, rows: string) {
    await expect(page.locator(rows).first()).toBeVisible();
    for (const t of await page.locator("table:visible").all()) {
      const fits = await t.evaluate((el) => ({ table: el.scrollWidth, box: el.parentElement!.clientWidth }));
      expect(fits.table).toBeLessThanOrEqual(fits.box);
      await expect(t.locator("thead")).toBeHidden();
    }
    // No cell of a table reaches past the phone's edge. (The rest of the page is not the subject here.)
    const edges = await page.locator("td:visible").evaluateAll((cells) => cells.map((c) => Math.round(c.getBoundingClientRect().right)));
    expect(Math.max(...edges)).toBeLessThanOrEqual(375);
    // Every cell but the first of a row names its column, and no label is empty.
    const labels = await page.locator(`${rows}`).first().locator("td").evaluateAll((cells) => cells.map((c, i) => (i === 0 ? "first" : getComputedStyle(c, "::before").content)));
    expect(labels.slice(1).every((l) => /^"[A-Za-z ]+"$/.test(l))).toBe(true);
  }

  test("#66: the proof pages of patching, image, rules and costs fit a phone", async ({ page }) => {
    await fakeLab(page);
    await page.goto("/");
    await page.getByRole("tab", { name: /Ops|Operations/ }).tap();
    for (const [open, rows] of [["patch-last-proof", '[data-testid^="patch-proof-lab"]'], ["image-last-proof", '[data-testid^="image-proof-"]'],
      ["rule-last-proof", '[data-testid="rule-proof-row"]'], ["cost-last-proof", '[data-testid="cost-proof-row"]']] as const) {
      await page.getByTestId(open).tap();
      await cards(page, rows);
      await page.getByRole("button", { name: /^(Back|← Back)/ }).first().tap();
    }
  });

  test("#66: AWS's own record on Audit fits a phone", async ({ page }) => {
    await fakeLab(page);
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit" }).tap();
    await page.getByTestId("trail-open").first().tap();
    await cards(page, '[data-testid="trail-write"]');
  });
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("#66: on a wide screen the proof tables are still tables with a header", async ({ page }) => {
    await fakeLab(page);
    await page.goto("/");
    await page.getByRole("tab", { name: /Operations/ }).click();
    await page.getByTestId("patch-last-proof").click();
    await expect(page.locator("table:visible thead").first()).toBeVisible();
    expect(await page.locator('[data-testid^="patch-proof-lab"] td').first().evaluate((el) => getComputedStyle(el).display)).toBe("table-cell");
  });
});
