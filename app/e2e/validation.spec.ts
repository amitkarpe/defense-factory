import { expect, test, type Page } from "@playwright/test";
import { teamLeaderApproves } from "./helpers.ts";

// The High findings of the independent validation (Issues #56 and #57), on sample data. No AWS, no lab.

/** A bridge that answers, as when another person runs the lab on this Mac. It holds nothing; every other call fails. */
async function fakeBridge(page: Page) {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const body: Record<string, unknown> = {
      "/api/health": { ok: true, approval: "TEST", approver: "test-agent", region: "lab" },
      "/api/servers": { servers: [] }, "/api/ledger": { entries: [] }, "/api/people": { file: false, people: [], problems: [] },
    };
    return path in body ? route.fulfill({ json: body[path] }) : route.abort();
  });
}

test("#56/1: a sample page stays on sample data when a bridge runs; the lab is a choice that is kept across a reload", async ({ page }) => {
  await fakeBridge(page);
  await page.goto("/");
  const mode = page.getByTestId("mode");
  await expect(page.getByTestId("mode-switch")).toHaveText("Use the lab");
  await expect(mode).toHaveText("Sample data. Nothing real runs.");
  await page.reload();
  await expect(page.getByTestId("mode-switch")).toHaveText("Use the lab");
  await expect(mode).toHaveText("Sample data. Nothing real runs.");
  // A person chooses the lab, with one confirm: it is kept.
  await page.getByTestId("mode-switch").click();
  await page.getByTestId("lab-yes").click();
  await expect(mode).toHaveText("🧪 Lab. Real servers. Test approvals.");
  await page.reload();
  await expect(mode).toHaveText("🧪 Lab. Real servers. Test approvals.");
  // And back to sample data: also kept.
  await page.getByRole("button", { name: "Use sample data" }).click();
  await expect(mode).toHaveText("Sample data. Nothing real runs.");
  await page.reload();
  await expect(page.getByTestId("mode-switch")).toHaveText("Use the lab");
  await expect(mode).toHaveText("Sample data. Nothing real runs.");
});

test("#56/6: on sample data the Audit tab shows sample lines only", async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/health") return route.fulfill({ json: { ok: true, approval: "TEST", approver: "t", region: "lab" } });
    if (path === "/api/ledger") return route.fulfill({ json: { entries: [{ id: "x", at: new Date().toISOString(), kind: "drop", mode: "LAB", who: "lab person", what: "lab-only-file.csv", outcome: "A lab line" }] } });
    return route.abort();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByTestId("review")).toBeVisible();
  await page.getByRole("tab", { name: "Audit" }).click();
  const audit = page.getByRole("tabpanel", { name: /Audit/ });
  await expect(audit.getByText("advisory-sample.csv")).toBeVisible();
  await expect(audit.getByText("lab-only-file.csv")).toHaveCount(0);
});

test("#56/2, #56/3, #56/4, #56/5: a skipped group is on the result, the proof and Audit; the same file again offers only what is open", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "7 servers need a fix" })).toBeVisible();
  await page.getByRole("checkbox", { name: /Include lodash / }).click();
  await page.getByRole("button", { name: "Approve fix on 5 servers" }).click();
  await teamLeaderApproves(page); // curl is critical: the Team leader gives the second approval
  await expect(page.getByText("lab-app-1, lab-app-2: lodash → 4.17.21 skipped on purpose by L1 ops engineer (you). Not chosen.")).toBeVisible();
  await page.getByRole("button", { name: "Open the proof page" }).click();
  const left = page.getByTestId("proof-left-out");
  await expect(left).toContainText("⚠️ Not complete. Some items are still open:");
  await expect(page.getByTestId("left-out-skipped")).toContainText("lodash → 4.17.21 on 2 servers (lab-app-1, lab-app-2), by L1 ops engineer (you)");
  await expect(page.getByTestId("left-out-skipped")).toContainText("CVE-2020-28500");
  await expect(page.getByTestId("left-out-person")).toContainText("kernel");
  await expect(page.getByTestId("proof-cves").first()).toContainText("CVE-");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("5 of 5 servers fixed and checked. Skipped on purpose: lodash (2 servers). Needs a person: 1 item")).toBeVisible();
  // The same file again: the fixed groups are handled, lodash is offered and marked as skipped before.
  await page.getByRole("tab", { name: "Security" }).click();
  await page.getByRole("button", { name: "Start again" }).click();
  await page.getByRole("button", { name: "Use the sample file" }).click();
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  await expect(page.getByTestId("handled")).toContainText("Handled before");
  await expect(page.getByTestId("skipped-before-lodash")).toContainText("Skipped on purpose on");
  // "Already handled" is checked against the log.
  await page.getByRole("button", { name: "Decline" }).click();
  await page.getByRole("button", { name: "Already handled" }).click();
  await expect(page.getByTestId("handled-doubt")).toContainText("The log does not show these as closed");
  await expect(page.getByTestId("handled-doubt")).toContainText("lodash → 4.17.21 on 2 servers");
  // #61/11: the open "needs a person" item is listed too.
  await expect(page.getByTestId("doubt-person")).toContainText("kernel on");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("handled-doubt")).toHaveCount(0);
});

test("#57/1: a row that cannot be read is an open item on the list, the result, the proof and Audit", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await page.locator("#advisory-files").setInputFiles([
    { name: "good.csv", mimeType: "text/csv", buffer: Buffer.from("cve,package,fixed_version,severity\nCVE-2023-38545,curl,8.4.0,critical\n") },
    { name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from("cve,package,patched_in,severity\nCVE-2022-3602,openssl,3.0.7,high\n") },
  ]);
  await expect(page.getByRole("heading", { name: "2 servers need a fix" })).toBeVisible();
  await expect(page.getByTestId("unread-row")).toContainText("Could not read: bad.csv");
  await page.getByRole("button", { name: "Approve fix on 2 servers" }).click();
  await teamLeaderApproves(page); // curl is critical: the Team leader gives the second approval
  await expect(page.getByText(/Could not read: bad\.csv/)).toBeVisible();
  await page.getByRole("button", { name: "Open the proof page" }).click();
  await expect(page.getByTestId("proof-left-out")).toContainText("Not complete");
  await expect(page.getByTestId("left-out-unread")).toContainText("bad.csv");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("2 of 2 servers fixed and checked. Could not read: 1 row")).toBeVisible();
});

test("#57/2: an unreadable file shows a red 'Could not read', the reason open, the columns, and 'could not be read' in Audit", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0xff, 0xd8]);
  const files: [string, Buffer, string][] = [
    ["empty.csv", Buffer.from(""), "the file is empty"],
    ["notice.txt", Buffer.from("Patch OpenSSH now. CVE-2024-6387 is used by attackers."), "a notice as text is read in the lab only"],
    ["scanner-export.csv", Buffer.from("Vulnerability ID,Product,Patched In\nCVE-2023-38545,curl,8.4.0\n"), "no column for package and fixed_version"],
    ["broken.json", Buffer.from('{"items": ['), "this is not valid JSON"],
    ["photo.png", png, "this is not a text file"],
  ];
  for (const [name, buffer, why] of files) {
    await page.locator("#advisory-files").setInputFiles({ name, mimeType: "text/plain", buffer });
    await expect(page.getByTestId("review")).toHaveText("❌ Could not read this file");
    const box = page.getByTestId("could-not-read");
    await expect(box).toContainText(`${name}: ${why}`);
    // #64: the column hint only where the columns were the problem.
    if (name === "scanner-export.csv") await expect(box).toContainText("Columns we read: cve, package, fixed_version, severity, title.");
    else await expect(page.getByTestId("column-help")).toHaveCount(0);
    await expect(box).toContainText("This is not an all-clear");
    await page.getByRole("button", { name: "Other files" }).click();
  }
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText(/^Could not be read\. A person reads it\./)).toHaveCount(5);
});

test("#57/5: on a phone all three tabs fit", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  for (const name of ["Security", "Ops", "Audit"]) {
    const tab = page.getByRole("tab", { name });
    await expect(tab).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("the sample drop zone offers only the file types that sample data reads", async ({ page }) => {
  await page.route("**/api/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.locator("#advisory-files")).toHaveAttribute("accept", /^\.csv,\.json,\.xlsx,/);
  await expect(page.locator("#advisory-files")).not.toHaveAttribute("accept", /\.txt/);
});
