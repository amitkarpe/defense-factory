// The files that a person chooses in the notice drawer (Goal 41, slice 2.2e). An .xlsx file is read in the page,
// as the old page did: only its cell values, as CSV text. Nothing in a file runs.

export interface ChosenFile {
  name: string;
  text: string;
}

/** What one chosen file holds for the notice reader: a text file as it is, an Excel sheet as CSV text. */
export async function fileAsNotice(
  file: Pick<File, 'name' | 'size' | 'arrayBuffer' | 'text'>,
): Promise<ChosenFile> {
  if (!/\.xlsx$/i.test(file.name)) return { name: file.name, text: await file.text() };
  const { xlsxToCsv, MAX_XLSX_BYTES } = await import('../../../../../app/src/core/xlsx.ts');
  // The size is checked before the bytes are read into memory; xlsxToCsv still checks what the file unpacks to.
  if (file.size > MAX_XLSX_BYTES) throw new Error('the Excel file is larger than 1 MB.');
  return { name: file.name, text: await xlsxToCsv(await file.arrayBuffer()) };
}
