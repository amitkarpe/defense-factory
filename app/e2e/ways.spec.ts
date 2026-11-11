import { expect, test } from "@playwright/test";
import { drop, dropUntilScannerReady } from "./helpers.ts";

// More ways in (Goal 18), in the lab. Runs only when asked: DF_E2E_WAYS=folder | mixed, with lab servers, the bridge started with
// DF_APPROVER=test-agent and DF_INBOX_DIR set to a folder that holds lab/scenarios/forwarded-notice.eml (lab/e2e.sh does this),
// and the AI agent (lab/agent.sh up).
//   folder   the mail folder: one forwarded mail is read with one click, gets its answer, and moves to "read".
//   mixed    one drop of five files: a mail with a table attached, a scanned PDF, and notices for GitLab, MongoDB and Docker.
const part = process.env.DF_E2E_WAYS ?? "";
const shots = process.env.DF_E2E_SHOTS ?? "test-results";
const dir = "../lab/scenarios";

test.describe("lab: the mail folder", () => {
  test.skip(part !== "folder", "lab only: set DF_E2E_WAYS=folder");

  test("a mail file that was saved into the mail folder is read with one click; the forwarded notice inside gets its answer", async ({ page }) => {
    test.setTimeout(15 * 60_000);
    await page.goto("/");
    await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
    const inbox = page.getByTestId("inbox");
    await expect(inbox).toContainText("Mail folder: 1 mail file waits", { timeout: 60_000 });
    await expect(inbox).toContainText("forwarded-notice.eml");
    await expect(inbox).toContainText("There is no mailbox login.");
    await page.screenshot({ path: `${shots}/w1-mail-folder.png`, fullPage: true });

    await page.getByTestId("inbox-read").click();
    await expect(page.getByTestId("review")).toHaveText("🙋 1 item needs a person", { timeout: 3 * 60_000 });
    const notes = page.getByTestId("intake-notes");
    await expect(notes).toContainText("📬 1 mail file from the mail folder.");
    await expect(notes).toContainText('✉️ forwarded-notice.eml: "Fwd: npm package lodash: command injection" from Sample Manager');
    // The notice is inside the forwarded mail. The register knows the part and its version.
    await expect(page.getByTestId("needs-person")).toContainText("ops-report uses lodash 4.17.20. The fixed version of this release line is 4.17.21.");
    await expect(page.getByTestId("needs-person")).toContainText("CVE-2021-23337");
    await expect(page.getByRole("button", { name: /^Approve fix/ })).toHaveCount(0);
    await page.screenshot({ path: `${shots}/w2-forwarded-mail.png`, fullPage: true });

    // The mail was read: the folder is empty now.
    await page.getByRole("button", { name: "Other files" }).click();
    await expect(inbox).toContainText("Mail folder: empty", { timeout: 30_000 });
  });
});

test.describe("lab: a mixed drop", () => {
  test.skip(part !== "mixed", "lab only: set DF_E2E_WAYS=mixed");

  test("one drop: a mail with a table attached, a scanned PDF, and notices for GitLab, MongoDB and Docker. Each ends in the right outcome", async ({ page }) => {
    test.setTimeout(45 * 60_000);
    await page.goto("/");
    await expect(page.getByTestId("mode")).toHaveText("🧪 Lab. Real servers. Test approvals.");
    await expect(page.getByTestId("lab-servers")).toContainText("2 lab servers online", { timeout: 60_000 });
    const files = ["mail-with-table.eml", "scanned-notice.pdf", "self-managed-notice.txt", "mongodb-notice.txt", "docker-notice.txt"].map((f) => `${dir}/${f}`);
    await dropUntilScannerReady(page, files);

    // 1. How the files were read: the attachment of the mail, and the scan.
    const notes = page.getByTestId("intake-notes");
    await expect(notes).toContainText('✉️ mail-with-table.eml: "SAMPLE advisory 2026-052: table attached" from Sample Agency Desk');
    await expect(notes).toContainText("1 attachment was read. Not read: logo.png (this kind of file is not read).");
    await expect(notes).toContainText("📷 scanned-notice.pdf is a scan. Its text was read on this Mac.");

    // 2. Fix: the table in the mail names jq. The scanner finds it on both servers.
    await expect(page.getByTestId("review")).toHaveText("2 servers need a fix");
    await expect(page.getByRole("checkbox", { name: /Include jq / })).toBeChecked();

    // 3. Needs a person, with the version from the register: GitLab is below the fixed version of its release line;
    //    the release line of Docker has no fixed version, so the next one is named.
    const person = page.getByTestId("needs-person");
    await expect(person).toContainText("We run GitLab 16.5.3. The fixed version of this release line is 16.5.6.");
    await expect(person).toContainText("We run Docker Engine 24.0.9. This release line has no fixed version in the notice. The next fixed version is 25.0.6.");

    // 4. No action: MongoDB is at or above the fixed version of its release line.
    await expect(page.getByTestId("current")).toContainText("MongoDB (CVE-2024-1351): We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line.");

    // 5. The scan was read letter for letter: the AI agent found its four rows.
    const scan = page.getByTestId("agent-note").filter({ hasText: "scanned-notice.pdf" });
    await expect(scan).toContainText("found 4 items");
    for (const cve of ["CVE-2025-15467", "CVE-2026-14457", "CVE-2026-92392", "CVE-2025-32462"]) await expect(scan).toContainText(cve);
    await page.screenshot({ path: `${shots}/w3-mixed-drop.png`, fullPage: true });

    // 6. The same loop as any file: Approve, the fix, the read-back, the proof.
    await page.getByRole("button", { name: "None" }).click();
    await page.getByRole("checkbox", { name: /Include jq / }).click();
    await page.getByRole("button", { name: /^Approve fix/ }).click();
    await expect(page.getByRole("heading", { name: "Fixed and checked again" })).toBeVisible({ timeout: 30 * 60_000 });
    await expect(page.getByText("2 of 2 servers are on the safe version.")).toBeVisible();
    await page.screenshot({ path: `${shots}/w4-fixed-from-mail.png`, fullPage: true });
    await page.getByRole("button", { name: "Open the proof page" }).click();
    await expect(page.getByRole("heading", { name: "Proof of fix" })).toBeVisible();
    await expect(page.getByText("mail-with-table.eml › advisory-2026-052.csv").first()).toBeVisible();
    await page.screenshot({ path: `${shots}/w5-proof.png`, fullPage: true });
  });
});
