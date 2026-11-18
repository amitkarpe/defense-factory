// The test mailbox, on the console (Goal 41, M2 slice 2.4c): the checks of the old page's app/e2e/mailbox.spec.ts. One
// fake notice that was mailed to the test inbox (lab/tools/mailbox-proof.sh) is copied into the mail folder with one
// click, and read there. A second click copies nothing. Runs only from lab/e2e.sh's own run of this spec (DF_E2E_LAB=1),
// with DF_E2E_MAILBOX=1, the bridge on a lab profile with an empty DF_INBOX_DIR, and the AgentMail key file in place.
import { expect, test } from '@playwright/test';
import { field, LAB, note, SHOTS, signedIn } from './kit.ts';

test.describe('lab: the test mailbox', () => {
  test.skip(
    !LAB || !process.env.DF_E2E_MAILBOX,
    'Set DF_E2E_LAB=1 and DF_E2E_MAILBOX=1 to run against the lab.',
  );

  test('a fake notice mailed to the test inbox is fetched into the mail folder and read with one click', async ({
    browser,
  }) => {
    test.setTimeout(5 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    await ben.goto('/notice');
    await ben.getByRole('button', { name: 'Read a notice' }).click();
    const drawer = ben.getByRole('dialog');
    const mailFolder = drawer.getByRole('region', { name: 'Mail folder' });

    // 1. The folder is empty before the fetch (the old page's "Mail folder: empty").
    await mailFolder.getByRole('button', { name: 'Open the mail folder' }).click();
    await expect(field(drawer, 'Mails that wait')).toHaveText('empty', { timeout: 60_000 });
    await expect(mailFolder.getByRole('button', { name: 'Get new mail' })).toBeVisible();
    await ben.screenshot({ path: `${SHOTS}/c-mb1-before.png`, fullPage: true });

    // 2. One click copies the mail that waits in the test inbox into the folder, as the old page's button did.
    await mailFolder.getByRole('button', { name: 'Get new mail' }).click();
    await expect(note(ben, '1 new mail copied to the mail folder.')).toBeVisible({ timeout: 60_000 });
    await expect(field(drawer, 'Mails that wait')).toHaveText('1');
    const readIt = mailFolder.getByRole('button', { name: /^Read agentmail-/ });
    await expect(readIt).toBeVisible();
    await ben.screenshot({ path: `${SHOTS}/c-mb2-fetched.png`, fullPage: true });

    // 3. Fetching again copies nothing.
    await mailFolder.getByRole('button', { name: 'Get new mail' }).click();
    await expect(note(ben, 'No new mail in the test mailbox.')).toBeVisible({ timeout: 60_000 });

    // 4. The mail is read with one click: the face of the notice, and its table as a file to use.
    await readIt.click();
    await expect(field(drawer, 'Subject')).not.toBeEmpty();
    await expect(drawer).toContainText('Advisory 2026-052 table');
    // The table that came with the mail is a part of its own: one attachment was read, with no AI reader needed.
    const use = mailFolder.getByRole('button', { name: /^Use / });
    await expect(use).toHaveCount(1);
    await expect(use).toHaveText(/\.csv$/);
    await use.click();
    const notes = drawer.getByRole('list', { name: 'How the files were read' });
    await expect(notes).toContainText('📬 1 mail file from the mail folder.');
    await drawer.getByRole('button', { name: 'Read', exact: true }).click();
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    await expect(field(found, 'Rows read')).not.toHaveText('0', { timeout: 2 * 60_000 });
    // A table needs no AI reader, as on the old page.
    await expect(field(found, 'AI reader')).toHaveCount(0);
    // Reading a mail of the folder moves it into "read" (a write), so the page does not say "Nothing has been written." (#468).
    await expect(found.locator('[data-part="explain-nothing-written"]')).toHaveCount(0);
    await ben.screenshot({ path: `${SHOTS}/c-mb3-read.png`, fullPage: true });
  });
});
