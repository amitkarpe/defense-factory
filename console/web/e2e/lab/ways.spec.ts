// More ways in, on the console (Goal 41, M2 slice 2.4c; Goal 42, M1 slice 1.2): the checks of the old page's
// app/e2e/ways.spec.ts, in its two parts. The mail folder: a mail file that a person saved there is read with one click,
// its notice gets its answer, and the mail moves to the folder "read". A mixed drop: one drop of five files — a mail with
// a table attached, a scanned PDF, and notices for GitLab, MongoDB and Docker — is read as one list, recorded as one
// notice, and the jq fix from the table in the mail is asked from it. Runs only from lab/e2e.sh (DF_E2E_LAB=1), which
// sets DF_E2E_WAYS=folder or mixed, the bridge with DF_INBOX_DIR (its mail folder) and the AI agent (lab/agent.sh up).
import { expect, test } from '@playwright/test';
import { auditIds, auditLine, approveNewest, field, LAB, note, SCENARIOS, SHOTS, signedIn } from './kit.ts';

const part = process.env.DF_E2E_WAYS ?? '';
/** The file field of the drawer: several files at once, as the old page's drop took them. */
const FILES = 'Or choose a file (CSV, JSON or text), or several files (Excel too)';

test.describe('lab: the mail folder', () => {
  test.skip(!LAB || part !== 'folder', 'Set DF_E2E_LAB=1 and DF_E2E_WAYS=folder to run against the lab.');

  test('a mail saved into the mail folder is read with one click; the forwarded notice inside gets its answer', async ({
    browser,
  }) => {
    test.setTimeout(15 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    // 1. The console is LIVE and the bridge answers as its own role, as the old page said "Lab. Real servers."
    await ben.goto('/');
    await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
    await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });

    // 2. The folder: one mail file waits, by name. The old page's words were "Mail folder: 1 mail file waits", and
    //    "There is no mailbox login."
    await ben.goto('/notice');
    await ben.getByRole('button', { name: 'Read a notice' }).click();
    const drawer = ben.getByRole('dialog');
    const mailFolder = drawer.getByRole('region', { name: 'Mail folder' });
    await mailFolder.getByRole('button', { name: 'Open the mail folder' }).click();
    await expect(field(drawer, 'Mails that wait')).toHaveText('1', { timeout: 60_000 });
    await expect(mailFolder).toContainText('There is no mailbox login.');
    const readIt = mailFolder.getByRole('button', { name: 'Read forwarded-notice.eml' });
    await expect(readIt).toBeVisible();
    await ben.screenshot({ path: `${SHOTS}/c-w1-mail-folder.png`, fullPage: true });

    // 3. One click reads the mail: its subject and sender, as the old page's line said them, and its part is the notice.
    await readIt.click();
    await expect(field(drawer, 'Subject')).toHaveText('Fwd: npm package lodash: command injection');
    await expect(field(drawer, 'From')).toContainText('Sample Manager');
    await mailFolder.getByRole('button', { name: 'Use forwarded-notice.txt' }).click();
    const notes = drawer.getByRole('list', { name: 'How the files were read' });
    await expect(notes).toContainText('📬 1 mail file from the mail folder.');
    await drawer.getByRole('button', { name: 'Read', exact: true }).click();

    // 4. The notice inside the forwarded mail: a person's, with the register's own words. One item needs a person.
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    await expect(field(found, 'State')).toHaveText('A person reads it', { timeout: 3 * 60_000 });
    await expect(field(found, '🙋 Needs a person')).toHaveText('1');
    const person = field(found, 'A person checks 1');
    await expect(person).toContainText(
      'ops-report uses lodash 4.17.20. The fixed version of this release line is 4.17.21.',
    );
    await expect(person).toContainText('CVE-2021-23337');
    // Nothing to ask for and nothing to confirm: the old page had no "Approve fix" button either.
    await expect(drawer.getByRole('button', { name: /^Record it|^Ask to fix|^Confirm:/ })).toHaveCount(0);
    await ben.screenshot({ path: `${SHOTS}/c-w2-forwarded-mail.png`, fullPage: true });

    // 5. The mail was read: it moved out of the folder (the old page's "Mail folder: empty").
    await mailFolder.getByRole('button', { name: 'Open the mail folder' }).click();
    await expect(field(drawer, 'Mails that wait')).toHaveText('empty', { timeout: 30_000 });
  });
});

test.describe('lab: a mixed drop', () => {
  test.skip(!LAB || part !== 'mixed', 'Set DF_E2E_LAB=1 and DF_E2E_WAYS=mixed to run against the lab.');

  test('one drop: a mail with a table attached, a scanned PDF, and notices for GitLab, MongoDB and Docker', async ({
    browser,
  }) => {
    test.setTimeout(45 * 60_000);
    const ben = await signedIn(browser, 'Ben Tan');
    // 1. The console is LIVE and the bridge answers as its own role (the old page: "2 lab servers online").
    await ben.goto('/');
    await expect(ben.getByText('LIVE', { exact: true }).first()).toBeVisible();
    await expect(ben.getByText(/defense-factory-bridge/).first()).toBeVisible({ timeout: 60_000 });

    await ben.goto('/notice');
    await ben.getByRole('button', { name: 'Read a notice' }).click();
    const drawer = ben.getByRole('dialog');
    const notes = drawer.getByRole('list', { name: 'How the files were read' });

    // 2. How the mail was read: its table became a file of its own, and what was not read is named.
    await drawer
      .getByLabel(FILES)
      .setInputFiles([
        `${SCENARIOS}/mail-with-table.eml`,
        `${SCENARIOS}/self-managed-notice.txt`,
        `${SCENARIOS}/mongodb-notice.txt`,
        `${SCENARIOS}/docker-notice.txt`,
      ]);
    await expect(notes).toContainText(
      '✉️ mail-with-table.eml: "SAMPLE advisory 2026-052: table attached" from Sample Agency Desk',
    );
    await expect(notes).toContainText(
      '1 attachment was read. Not read: logo.png (this kind of file is not read).',
    );

    // 3. The scanned PDF joins the same drop: it is one more chosen file, so the four files before it stay chosen.
    await drawer
      .getByLabel("Or read a scanned PDF (on the bridge's Mac)")
      .setInputFiles(`${SCENARIOS}/scanned-notice.pdf`);
    await expect(notes).toContainText('📷 scanned-notice.pdf is a scan. Its text was read on the bridge');
    const chosen = drawer.getByRole('list', { name: 'The files chosen' });
    await expect(chosen.getByRole('listitem')).toHaveCount(5);
    await expect(chosen).toContainText('mail-with-table.eml › advisory-2026-052.csv');
    await expect(chosen).toContainText('scanned-notice.txt');

    // 4. The five files give one list: the table in the mail names jq, and the scanner finds it on both servers.
    await drawer.getByRole('button', { name: 'Read', exact: true }).click();
    const found = drawer.getByRole('region', { name: 'What the reader found' });
    await expect(field(found, 'Servers that need a fix')).toHaveText('2', { timeout: 5 * 60_000 });
    // GitLab and Docker are ours to patch by hand, with the version from the register; MongoDB is at or above its fix.
    await expect(found).toContainText(
      'We run GitLab 16.5.3. The fixed version of this release line is 16.5.6.',
    );
    await expect(found).toContainText(
      'We run Docker Engine 24.0.9. This release line has no fixed version in the notice. The next fixed version is 25.0.6.',
    );
    const current = found.getByRole('region', { name: '✅ At or above the fixed version' });
    await expect(current).toContainText('MongoDB (CVE-2024-1351)');
    await expect(current).toContainText(
      'We run MongoDB 7.0.8. That is at or above 7.0.6, the fixed version of this release line.',
    );
    // The scan was read letter for letter on the bridge's Mac: its four rows are in the same list.
    for (const cve of ['CVE-2025-15467', 'CVE-2026-14457', 'CVE-2026-92392', 'CVE-2025-32462'])
      await expect(found).toContainText(cve);
    await ben.screenshot({ path: `${SHOTS}/c-w3-mixed-drop.png`, fullPage: true });

    // The lines of earlier fixes have the same words: the new line is the one that is not here yet.
    const mei = await signedIn(browser, 'Mei Lin');
    const known = await auditIds(mei, /servers? fixed and checked/);

    // 5. One drop, one notice: the five files are recorded together. The jq fix from the mail's table is the one asked,
    //    as the old page ticked it and left the rest; its proof names the mail and the part it came from.
    await drawer.getByRole('button', { name: 'Record it to fix it' }).click();
    await expect(note(ben, 'Recorded. Ask to fix it, or to decline it.')).toBeVisible({ timeout: 60_000 });
    await expect(drawer.getByRole('checkbox', { name: /^jq → / })).toBeChecked();
    const boxes = drawer.getByRole('checkbox');
    for (let i = 0; i < (await boxes.count()); i++) {
      const box = boxes.nth(i);
      const label = await box.evaluate((el) => el.closest('label')?.textContent?.trim() ?? '');
      if (!label.startsWith('jq → ')) await box.uncheck();
    }
    await expect(drawer.getByRole('button', { name: 'Ask to fix 1 group' })).toBeEnabled();
    await drawer.getByRole('button', { name: 'Ask to fix 1 group' }).click();
    await expect(note(ben, /^Asked\./)).toBeVisible({ timeout: 30_000 });

    // 6. Mei, a manager who did not ask, approves: the fix runs, is read back, and its proof names the mail and its part.
    await approveNewest(mei);
    await expect(note(mei, 'Approved. The fix runs')).toBeVisible({ timeout: 60_000 });
    const line = await auditLine(mei, /servers? fixed and checked/, undefined, known);
    await expect(line).toContainText('2 of 2 servers fixed and checked');
    await line.getByRole('button').first().click();
    const proof = mei.getByRole('dialog');
    await expect(field(proof, 'Proof')).toHaveText('2 of 2 servers fixed and checked again.');
    await expect(field(proof, 'Advisory')).toContainText('mail-with-table.eml › advisory-2026-052.csv');
    await mei.screenshot({ path: `${SHOTS}/c-w4-fixed-from-mail.png`, fullPage: true });
  });
});
