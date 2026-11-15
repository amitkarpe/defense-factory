// The mail folder and a mail file in the notice drawer (Goal 41, M2 slice 2.4c): the old page's own reader
// (app/src/core/eml.ts), moved to the console, with its own words. A mail file that a person chooses gives each
// readable attachment as a file of its own, with the old page's label ("a-mail.eml › table.csv"), so the fix that is
// asked for names the mail and the part it came from, as the old page's proof did.
import { looksBinary } from '../../../../../app/src/core/advisory.ts';
import { looksLikeMail, mailNote, MAX_EML_BYTES, parseMail } from '../../../../../app/src/core/eml.ts';
import type { MailFolder } from '../../../../contract/notice.ts';
import type { ChosenFile } from './files.ts';

/** The old page's cut of a long name: the mail keeps its start, the attachment keeps its end. */
const MAIL = 50;
const ATTACHMENT = 60;

/** A mail file's contents for the notice reader, or null when a file that ends `.eml` is not a mail. */
export type MailAsFiles = { files: ChosenFile[]; note: string } | null;

/**
 * One chosen file, as the old page read a mail: each readable attachment becomes a file of its own, and the words of
 * the mail itself go on when they name a CVE number (or when no attachment could be read). The note says how many
 * attachments were read and what was left out, as the old page's line did.
 */
export async function mailAsFiles(
  file: Pick<File, 'name' | 'size' | 'arrayBuffer' | 'text'>,
): Promise<MailAsFiles> {
  if (!/\.eml$/i.test(file.name)) return null;
  if (file.size > MAX_EML_BYTES) throw new Error('the mail is larger than 8 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A file that ends .eml but is not a mail is a text file: the old page read it as one.
  if (!looksLikeMail(new TextDecoder('latin1').decode(bytes.subarray(0, 16_384)))) return null;
  const mail = parseMail(bytes);
  const files: ChosenFile[] = [];
  let read = 0;
  for (const part of mail.files) {
    // The old page's label: the mail, then the attachment. The fix keeps it, so its proof names both.
    const name = `${file.name.slice(0, MAIL)} › ${part.name.slice(-ATTACHMENT)}`;
    if (/\.pdf$/i.test(part.name)) {
      mail.skipped.push(`${part.name} (a PDF: read it as a scan)`);
      continue;
    }
    try {
      // The Excel reader stays out of the page until a mail carries a sheet (as in files.ts).
      const { xlsxToCsv } = /\.xlsx$/i.test(part.name)
        ? await import('../../../../../app/src/core/xlsx.ts')
        : { xlsxToCsv: null };
      const text = xlsxToCsv
        ? await xlsxToCsv(part.bytes.slice().buffer as ArrayBuffer)
        : new TextDecoder().decode(part.bytes);
      if (!text.trim()) {
        mail.skipped.push(`${part.name} (no text in it)`);
        continue;
      }
      // A damaged attachment is never counted as one that was read (validation #80/3).
      if (looksBinary(text)) {
        mail.skipped.push(`${part.name} (this kind of file is not read)`);
        continue;
      }
      files.push({ name, text });
      read += 1;
    } catch (e) {
      mail.skipped.push(`${part.name} (${e instanceof Error ? e.message : 'it could not be read'})`);
    }
  }
  if (mail.text && (/CVE-\d{4}-\d{4,7}/i.test(mail.text) || !files.length))
    files.unshift({ name: file.name, text: mail.text });
  return { files, note: mailNote(file.name, mail, read, 0) };
}

/** How many mail files wait, in the old page's words: its own sentence, or "empty" when none does. */
export const waitingWords = (folder: Pick<MailFolder, 'waiting' | 'words'>): string =>
  folder.words || (folder.waiting ? String(folder.waiting) : 'empty');

/** What a fetch from the test mailbox says, in the old page's words. */
export const pulledWords = (fetched: number): string =>
  fetched ? `${fetched} new mail copied to the mail folder.` : 'No new mail in the test mailbox.';

/** How a mail file from the folder was used, as the old page's line said it. */
export const folderNote = (): string => '📬 1 mail file from the mail folder.';

/** How a scanned PDF was read, as the old page's line said it (the scan runs on the bridge's Mac). */
export const scanNote = (name: string): string =>
  `📷 ${name} is a scan. Its text was read on the bridge's Mac. Check the numbers against the original.`;
