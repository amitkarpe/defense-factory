// The files that a person chooses in the notice drawer (Goal 41, slice 2.2e). An .xlsx file is read in the page,
// as the old page did: only its cell values, as CSV text. Nothing in a file runs.

export interface ChosenFile {
  name: string;
  text: string;
}

/** Why a picked `.xlsm` file is not read (Issue #494, item 1): it can hold macros, and no macro ever runs here. */
const MACROS_LINE =
  '.xlsm files are not read because they can hold macros. Save it as .xlsx and pick it again.';

/**
 * The files chosen for one read, with the files just picked (Issue #494, item 2). A file picked again replaces the file
 * of its name in its own place: the drawer then holds one chip for it, with the new text, and never a stale one. Two
 * files of one name cannot be told apart later either — a record, a fix and a reply all name a file by its name only.
 */
export function addChosen(chosen: readonly ChosenFile[], found: readonly ChosenFile[]): ChosenFile[] {
  const next = [...chosen];
  for (const file of found) {
    const at = next.findIndex((c) => c.name === file.name);
    if (at === -1) next.push(file);
    else next[at] = file;
  }
  return next;
}

/** The chosen files without the one on that line (Issue #494, item 2): its chip goes at once, and the rest stay put. */
export function withoutChosen(chosen: readonly ChosenFile[], at: number): ChosenFile[] {
  return chosen.filter((_, i) => i !== at);
}

/** What one chosen file holds for the notice reader: a text file as it is, an Excel sheet as CSV text. */
export async function fileAsNotice(
  file: Pick<File, 'name' | 'size' | 'arrayBuffer' | 'text'>,
): Promise<ChosenFile> {
  // An .xlsm file is refused before anything is read: it is not a text file, so it must never be read as one.
  if (/\.xlsm$/i.test(file.name)) throw new Error(MACROS_LINE);
  if (!/\.xlsx$/i.test(file.name)) return { name: file.name, text: await file.text() };
  const { xlsxToCsv, MAX_XLSX_BYTES } = await import('../../../../../app/src/core/xlsx.ts');
  // The size is checked before the bytes are read into memory; xlsxToCsv still checks what the file unpacks to.
  if (file.size > MAX_XLSX_BYTES) throw new Error('the Excel file is larger than 1 MB.');
  return { name: file.name, text: await xlsxToCsv(await file.arrayBuffer()) };
}
