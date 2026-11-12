import { expect, test } from "@playwright/test";

// The test mailbox (Goal 36, Issue #173), in the lab. Runs only when asked: DF_E2E_MAILBOX=1, with the lab bridge (a lab profile, DF_INBOX_DIR set to an
// empty folder), the page in lab mode, the AgentMail key file in place, and one fake notice (a mail with a small table attached) that was mailed to the test inbox before (lab/tools/mailbox-proof.sh).
const shots = process.env.DF_E2E_SHOTS ?? "test-results";

test.describe("lab: the test mailbox", () => {
  test.skip(!process.env.DF_E2E_MAILBOX, "lab only: set DF_E2E_MAILBOX=1");

  test("a fake notice mailed to the test inbox is fetched into the mail folder and read with one click", async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await page.goto("/");
    const inbox = page.getByTestId("inbox");
    await expect(inbox).toContainText("Mail folder: empty", { timeout: 60_000 });
    await page.screenshot({ path: `${shots}/m1-before.png`, fullPage: true });
    await page.getByTestId("inbox-pull").click();
    await expect(page.getByTestId("inbox-pulled")).toContainText("1 new mail copied to the mail folder.", { timeout: 60_000 });
    await expect(inbox).toContainText("Mail folder: 1 mail file waits");
    await expect(inbox).toContainText("agentmail-");
    await page.screenshot({ path: `${shots}/m2-fetched.png`, fullPage: true });
    // Fetching again copies nothing.
    await page.getByTestId("inbox-pull").click();
    await expect(page.getByTestId("inbox-pulled")).toContainText("No new mail in the test mailbox.", { timeout: 60_000 });
    await page.getByTestId("inbox-read").click();
    const notes = page.getByTestId("intake-notes");
    await expect(notes).toContainText("📬 1 mail file from the mail folder.", { timeout: 2 * 60_000 });
    await expect(notes).toContainText("Advisory 2026-052 table");
    // The table that came with the mail is read into rows: the page has an answer for each, with no AI reader needed.
    await expect(notes).toContainText("1 attachment was read.");
    await expect(page.getByTestId("review")).toBeVisible({ timeout: 2 * 60_000 });
    await page.screenshot({ path: `${shots}/m3-read.png`, fullPage: true });
  });
});
