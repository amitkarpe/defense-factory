import { expect, test, type Page } from "@playwright/test";
import { commandsSent, drop, dropUntilScannerReady, savePdf } from "./helpers.ts";

// Goal 4: every notice gets an answer. Four sample notices end in the four outcomes:
// Fix, Hosted (no action), Not ours, Needs a person. "Hosted" and "Not ours" are confirmed with one
// click; that click writes one line to the log and sends nothing to any server.
// It approves no fix. Run it before the fixes, while the servers still have their findings:
//   DF_E2E_LAB=1 DF_E2E_OUTCOMES=1 npx playwright test e2e/outcomes.spec.ts
// Needs the bridge started with DF_REGISTER_FILE=../lab/scenarios/product-register.json (lab/e2e.sh does that),
// lab/agent.sh up and the page. DF_E2E_NO_SERVERS=1 leaves out the Fix notice and the Not-ours notice, for a check
// with no lab servers ("not ours" needs an answer from every online server).
const dir = "../lab/scenarios";
const shots = process.env.DF_E2E_SHOTS ?? "../.e2e-results";
const servers = !process.env.DF_E2E_NO_SERVERS;

test.skip(!process.env.DF_E2E_LAB || !process.env.DF_E2E_OUTCOMES, "Set DF_E2E_LAB=1 and DF_E2E_OUTCOMES=1 to run against the lab.");

const tiles = async (page: Page, want: Partial<Record<"fix" | "hosted" | "not-ours" | "person", number>>) => {
  for (const [id, n] of Object.entries(want)) await expect(page.getByTestId(`outcome-${id}`)).toHaveAttribute("data-count", String(n));
};
const lines = async (page: Page, text: string | RegExp) => {
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByRole("heading", { name: "Who approved what" })).toBeVisible();
  await page.waitForTimeout(1500); // the log is read from disk
  const n = await page.getByText(text).count();
  await page.getByRole("tab", { name: "Security" }).click();
  return n;
};

test("lab: four notices end in the four outcomes; a confirm writes one line and sends nothing to a server", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  await page.goto("/");
  if (servers) await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
  const review = page.getByTestId("review");
  const before = { hosted: await lines(page, "☁️ Hosted, no action: confirmed"), notOurs: await lines(page, "🚫 Not ours: confirmed") };
  const noApprove = () => expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0);

  // 1. Fix: a vendor mail about Linux packages. The scanner finds them on both servers.
  if (servers) {
    await dropUntilScannerReady(page, `${dir}/vendor-notice.txt`);
    await expect(review).toHaveText("2 servers need a fix");
    await tiles(page, { fix: 3, hosted: 0, person: 0 });
    await expect(page.getByTestId("not-ours")).toContainText("CVE-2021-44228"); // its log4j row: no server has it, the register does not list it
    await expect(page.getByRole("button", { name: "Approve fix on 2 servers" })).toBeVisible(); // not pressed here
    await page.screenshot({ path: `${shots}/o1-fix.png`, fullPage: true });
    await page.getByRole("button", { name: "Other files" }).click();
  }

  // 2. Hosted, no action: the register says the vendor runs and patches Confluence.
  await drop(page, `${dir}/hosted-product-notice.txt`);
  await expect(review).toHaveText("☁️ Hosted. No action needed", { timeout: 120_000 });
  await tiles(page, { fix: 0, hosted: 1, "not-ours": 0, person: 0 });
  await expect(page.getByTestId("hosted")).toContainText("Confluence");
  await expect(page.getByTestId("hosted")).toContainText("CVE-2023-22515");
  await expect(page.getByTestId("hosted")).toContainText("The vendor runs and patches it");
  await noApprove();
  let sent = await commandsSent(page);
  await page.getByRole("button", { name: "Confirm: no action" }).click();
  await expect(page.getByTestId("hosted-confirmed")).toHaveText("✅ Recorded. Nothing was sent to any server.");
  expect(await commandsSent(page)).toBe(sent); // the click sent no command
  await page.screenshot({ path: `${shots}/o2-hosted.png`, fullPage: true });

  // The reply page for the sender of this notice: received, applies to, what was done. It is closed.
  await page.getByTestId("reply-links").getByRole("button", { name: "hosted-product-notice.txt" }).click();
  await expect(page.getByRole("heading", { name: "Reply to a security notice" })).toBeVisible();
  await expect(page.getByTestId("reply-status")).toContainText("Closed");
  await expect(page.getByTestId("reply-hosted")).toContainText("A person confirmed that no action is needed");
  await expect(page.getByTestId("reply")).toContainText("Received on");
  await expect(page.getByTestId("reply")).toContainText("Test approval by agent. Not a human approval.");
  await page.screenshot({ path: `${shots}/o2r-reply-hosted.png`, fullPage: true });
  await savePdf(page, `${shots}/reply-hosted-product-notice.pdf`);
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("button", { name: "Other files" }).click();

  // 3. Not ours: network devices and Windows. Not in the register, not on any server.
  if (servers) {
  await drop(page, `${dir}/other-products-notice.txt`);
  await expect(review).toHaveText("🚫 Not ours. No action needed", { timeout: 120_000 });
  await tiles(page, { fix: 0, hosted: 0, person: 0 });
  for (const cve of ["CVE-2023-20198", "CVE-2023-4966", "CVE-2024-38063"]) await expect(page.getByTestId("not-ours")).toContainText(cve);
  await noApprove();
  sent = await commandsSent(page);
  await page.getByRole("button", { name: "Confirm: not ours" }).click();
  await expect(page.getByTestId("not-ours-confirmed")).toBeVisible();
  expect(await commandsSent(page)).toBe(sent);
  await page.screenshot({ path: `${shots}/o3-not-ours.png`, fullPage: true });
  await page.getByRole("button", { name: "Other files" }).click();
  }

  // 4. Needs a person: we run GitLab ourselves, and there is no fixed command for it. Nothing to confirm, nothing to approve.
  await drop(page, `${dir}/self-managed-notice.txt`);
  await expect(review).toHaveText(/^🙋 [0-9]+ items? needs? a person$/, { timeout: 120_000 });
  await tiles(page, { fix: 0, hosted: 0, "not-ours": 0, person: 1 });
  await expect(page.getByTestId("needs-person")).toContainText("GitLab");
  await expect(page.getByTestId("needs-person")).toContainText("Owner: Platform team");
  await noApprove();
  await expect(page.getByRole("button", { name: /^Confirm:/ })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/o4-needs-person.png`, fullPage: true });
  await page.getByTestId("reply-links").getByRole("button", { name: "self-managed-notice.txt" }).click();
  await expect(page.getByTestId("reply-status")).toContainText("Open");
  await expect(page.getByTestId("reply-person")).toContainText("Handed to a person");
  await page.getByRole("button", { name: "← Back" }).click();
  await page.getByRole("button", { name: "Other files" }).click();

  // 4b. A library inside our own tool: the register lists it as a part of ops-report.
  await drop(page, `${dir}/own-tool-notice.txt`);
  await expect(review).toHaveText(/^🙋 [0-9]+ items? needs? a person$/, { timeout: 120_000 });
  await expect(page.getByTestId("needs-person")).toContainText("ops-report");
  await expect(page.getByTestId("needs-person")).toContainText("Owner: Development team");
  await noApprove();

  // The log has one line for each: the two confirmations, and the outcome on the line of each drop.
  expect(await lines(page, "☁️ Hosted, no action: confirmed")).toBe(before.hosted + 1);
  if (servers) expect(await lines(page, "🚫 Not ours: confirmed")).toBe(before.notOurs + 1);
  await page.getByRole("tab", { name: "Audit" }).click();
  await expect(page.getByText("Confirmed: hosted, no action. Nothing was sent to any server.").first()).toBeVisible();
  if (servers) await expect(page.getByText("Confirmed: not ours. Nothing was sent to any server.").first()).toBeVisible();
  await expect(page.getByText(/0 servers affected\. Needs a person: 1$/).first()).toBeVisible();
  await expect(page.getByText(/0 servers affected\. Hosted, no action: 1$/).first()).toBeVisible();
  if (servers) await expect(page.getByText(/2 servers affected\. Fix: 3 · Not ours: 1$/).first()).toBeVisible();
  await page.screenshot({ path: `${shots}/o5-audit.png`, fullPage: true });
});
