// The mail file and the mail folder in the notice drawer (Goal 41, M2 slice 2.4c), on this Mac: the old page's own
// reader, and its own words. No lab, no bridge and no AWS.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { folderNote, mailAsFiles, pulledWords, scanNote, waitingWords } from './mail.ts';

const scenario = (name: string): File =>
  new File([readFileSync(new URL(`../../../../../lab/scenarios/${name}`, import.meta.url))], name);

test('a mail that was chosen gives its attachment as a file of its own, with the old page’s name and note', async () => {
  const mail = await mailAsFiles(scenario('mail-with-table.eml'));
  assert.ok(mail);
  // One attachment was read: the table. The note says so, and names what was left out, as the old page did.
  assert.match(
    mail.note,
    /^✉️ mail-with-table\.eml: "SAMPLE advisory 2026-052: table attached" from Sample Agency Desk/,
  );
  assert.match(mail.note, /1 attachment was read\. Not read: logo\.png \(this kind of file is not read\)\.$/);
  assert.deepEqual(
    mail.files.map((f) => f.name),
    ['mail-with-table.eml › advisory-2026-052.csv'],
  );
  assert.match(mail.files[0]!.text, /^cve,package,fixed_version,severity,title$/m);
  assert.match(mail.files[0]!.text, /^CVE-2026-49839,jq,1\.8\.1-60\.amzn2023,high,/m);
});

test('a forwarded mail gives the notice inside it, as the mail’s own words', async () => {
  const mail = await mailAsFiles(scenario('forwarded-notice.eml'));
  assert.ok(mail);
  assert.deepEqual(
    mail.files.map((f) => f.name),
    ['forwarded-notice.eml'],
  );
  assert.match(mail.files[0]!.text, /CVE-2021-23337/);
  assert.match(mail.files[0]!.text, /Forwarded mail\./);
  assert.match(mail.files[0]!.text, /update lodash to 4\.17\.21/);
  assert.match(
    mail.note,
    /^✉️ forwarded-notice\.eml: "Fwd: npm package lodash: command injection" from Sample Manager/,
  );
  assert.match(mail.note, /No attachment was read\.$/);
});

test('a file that ends .eml but is not a mail, and any other file, is read as a plain file', async () => {
  assert.equal(await mailAsFiles(new File(['cve,package\n'], 'cve,package.eml')), null);
  assert.equal(await mailAsFiles(new File(['cve,package\n'], 'notice.csv')), null);
});

test('a mail over 8 MB is refused before its bytes are read', async () => {
  await assert.rejects(
    mailAsFiles({
      name: 'big.eml',
      size: 8 * 1024 * 1024 + 1,
      text: async () => '',
      arrayBuffer: async () => {
        throw new Error('the bytes were read');
      },
    }),
    /larger than 8 MB/,
  );
});

test('the mail folder says how many mails wait, and what a fetch did, in the old page’s words', () => {
  assert.equal(waitingWords({ waiting: 0, words: '' }), 'empty');
  assert.equal(waitingWords({ waiting: 1, words: '' }), '1');
  assert.equal(waitingWords({ waiting: 3, words: '' }), '3');
  // The drawer's own sentence about this Mac stands in place of a count on a page with no folder.
  assert.equal(waitingWords({ waiting: 0, words: 'Sample data.' }), 'Sample data.');
  assert.equal(pulledWords(1), '1 new mail copied to the mail folder.');
  assert.equal(pulledWords(0), 'No new mail in the test mailbox.');
  assert.equal(folderNote(), '📬 1 mail file from the mail folder.');
  assert.match(
    scanNote('scanned-notice.pdf'),
    /^📷 scanned-notice\.pdf is a scan\. Its text was read on the bridge's Mac\. Check the numbers against the original\.$/,
  );
});
