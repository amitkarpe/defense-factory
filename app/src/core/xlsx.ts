// Reads an Excel file (.xlsx) into CSV text, so it goes through the same parser as a CSV advisory.
// The file is untrusted: a size limit, a limit on what it unpacks to, and only cell values are read.
// Nothing in the file runs: no macros, and formulas are never worked out (a formula cell gives the
// value that Excel saved with it, as text). Works in the browser and in Node.

import { readSheet } from "read-excel-file/universal";
import { MAX_ROWS } from "./advisory.ts";

export const MAX_XLSX_BYTES = 1024 * 1024;
/** An .xlsx file is a zip. This is the most it may unpack to, by its own table of contents. */
export const MAX_XLSX_UNPACKED = 20 * 1024 * 1024;
const MAX_COLUMNS = 40;
const MAX_CELL = 300;

export const isXlsx = (file: { name: string }) => /\.xlsx$/i.test(file.name);

/** Adds up the unpacked sizes that the zip's table of contents declares. Null when it is not a readable zip. */
export function declaredSize(data: ArrayBuffer): number | null {
  const v = new DataView(data);
  if (v.byteLength < 22 || v.getUint32(0, true) !== 0x04034b50) return null;
  // The end record sits in the last 64 KB.
  let end = -1;
  for (let i = v.byteLength - 22; i >= Math.max(0, v.byteLength - 65_557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) return null;
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > v.byteLength || v.getUint32(at, true) !== 0x02014b50) return null;
    total += v.getUint32(at + 24, true);
    at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return total;
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value).replace(/\s+/g, " ").trim().slice(0, MAX_CELL);
  return "";
}

const csvCell = (text: string) => (/[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** The first sheet of an .xlsx file as CSV text. Throws a plain sentence when the file cannot be used. */
export async function xlsxToCsv(data: ArrayBuffer): Promise<string> {
  if (data.byteLength > MAX_XLSX_BYTES) throw new Error("the Excel file is larger than 1 MB");
  const unpacked = declaredSize(data);
  if (unpacked === null) throw new Error("this is not a readable Excel file (.xlsx)");
  if (unpacked > MAX_XLSX_UNPACKED) throw new Error("the Excel file unpacks to more than 20 MB");
  let rows: unknown[][];
  try { rows = (await readSheet(data)) as unknown[][]; } catch { throw new Error("this is not a readable Excel file (.xlsx)"); }
  if (!Array.isArray(rows) || !rows.length) throw new Error("the first sheet of the Excel file is empty");
  // One line more than the parser reads, so it can say that rows were left out.
  return rows.slice(0, MAX_ROWS + 2)
    .map((row) => (Array.isArray(row) ? row : []).slice(0, MAX_COLUMNS).map((c) => csvCell(cellText(c))).join(","))
    .join("\n");
}
