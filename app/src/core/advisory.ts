// Reads a vulnerability advisory (CSV or JSON) into plain rows.
// Pure and bounded: no network, no file system. Input is untrusted.

export type Severity = "critical" | "high" | "medium" | "low" | "unknown";

export interface AdvisoryItem {
  cve: string;
  pkg: string;
  fixedVersion: string;
  severity: Severity;
  title: string;
  source: string;
}

export interface ParseResult {
  items: AdvisoryItem[];
  /** Plain-English notes about rows that could not be used. */
  problems: string[];
}

export const MAX_BYTES = 256 * 1024;
export const MAX_ROWS = 500;

const CVE = /^CVE-\d{4}-\d{4,7}$/;
const PKG = /^[A-Za-z0-9@][A-Za-z0-9@._+/-]{0,99}$/;
const VERSION = /^[0-9][A-Za-z0-9.+:~_-]{0,59}$/;

const ALIASES: Record<keyof Omit<AdvisoryItem, "source">, string[]> = {
  cve: ["cve", "cve_id", "cveid", "id", "vulnerability", "vulnerability_id"],
  pkg: ["package", "pkg", "package_name", "name", "software", "component"],
  fixedVersion: ["fixed_version", "fixed", "fix_version", "fixed_in", "patched_version", "upgrade_to"],
  severity: ["severity", "sev", "rating", "risk"],
  title: ["title", "summary", "description"],
};

/** The column names we read, for people: the first name of each column. Other common names are accepted too. */
export const COLUMNS = "cve, package, fixed_version, severity, title";
export const COLUMN_HELP = `Columns we read: ${COLUMNS}. Other names are accepted too, for example cve_id, package_name, fixed_in.`;

function norm(key: string): string {
  return key.trim().replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[\s-]+/g, "_");
}

function toSeverity(raw: string): Severity {
  const v = raw.trim().toLowerCase();
  if (v === "critical" || v === "high" || v === "medium" || v === "low") return v;
  if (v === "moderate") return "medium";
  if (v === "important") return "high";
  return "unknown";
}

/** Splits CSV text into rows of cells. Handles quotes, doubled quotes, LF and CRLF. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function pick(record: Record<string, unknown>, field: keyof typeof ALIASES): string {
  for (const alias of ALIASES[field]) {
    const value = record[alias];
    if (typeof value === "string" || typeof value === "number") return String(value).trim();
  }
  return "";
}

function toItem(record: Record<string, unknown>, label: string, source: string, problems: string[]): AdvisoryItem | null {
  const cve = pick(record, "cve").toUpperCase();
  const pkg = pick(record, "pkg");
  const fixedVersion = pick(record, "fixedVersion").replace(/^v(?=\d)/i, "");
  if (!pkg) { problems.push(`${label}: no package name`); return null; }
  if (!PKG.test(pkg)) { problems.push(`${label}: the package name has characters we do not accept`); return null; }
  if (!fixedVersion) { problems.push(`${label}: no fixed version for ${pkg}`); return null; }
  if (!VERSION.test(fixedVersion)) { problems.push(`${label}: the fixed version for ${pkg} is not a version number`); return null; }
  if (!CVE.test(cve)) { problems.push(`${label}: no valid CVE number for ${pkg}`); return null; }
  return {
    cve, pkg, fixedVersion,
    severity: toSeverity(pick(record, "severity")),
    title: pick(record, "title").slice(0, 200),
    source,
  };
}

function normalizeKeys(obj: unknown): Record<string, unknown> | null {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return null;
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(obj)) out[norm(k)] = v;
  return out;
}

/** A picture, a PDF or another binary file read as text: a zero byte, or many characters that are not text. One stray bad character in a mail is still text. */
export function looksBinary(text: string): boolean {
  const head = text.replace(/^\uFEFF/, "").slice(0, 4096);
  if (head.includes("\u0000")) return true;
  const bad = head.match(/\uFFFD/g)?.length ?? 0;
  return bad >= 8 || (head.length > 0 && bad / head.length > 0.02);
}
export const NOT_TEXT = "this is not a text file. Use CSV, Excel or JSON";
/** On sample data: the page also reads a mail file with a table attached (validation #91/6). The lab names its own ways. */
export const NOT_TEXT_SAMPLE = `${NOT_TEXT}, or a mail file (.eml) with one of these attached`;
/** Sample mode reads tables only. A notice as text goes to the AI agent, and that runs in the lab (validation #64). */
export const TEXT_IN_LAB = "a notice as text is read in the lab only, by the AI agent. Here, use CSV, Excel or JSON";

/** Files that are a table go straight to the parser. Anything else is free text, for the AI reader in the lab. */
export function isTableFile(name: string, text: string): boolean {
  if (/\.(csv|json|xlsx)$/i.test(name)) return true; // the page sends the cell values of an Excel file as CSV text
  try { JSON.parse(text); return true; } catch { return false; } // a mail that starts with "[EXTERNAL]" is still free text
}

/** A reason that is about the columns of a table that was read: only then does the column hint help. */
export const isColumnProblem = (problem: string): boolean => /: (the first line must name the columns|no column for )/.test(problem);

/** Reads one advisory file. `source` is the file name, shown to the user. */
export function parseAdvisory(text: string, source: string): ParseResult {
  const problems: string[] = [];
  if (new TextEncoder().encode(text).length > MAX_BYTES) {
    return { items: [], problems: [`${source}: the file is larger than 256 KB`] };
  }
  const clean = text.replace(/^﻿/, "");
  const trimmed = clean.trim();
  if (!trimmed) return { items: [], problems: [`${source}: the file is empty`] };
  // A picture, a PDF or another binary file read as text: say so, instead of a column problem.
  if (looksBinary(clean)) return { items: [], problems: [`${source}: ${NOT_TEXT}`] };

  let records: { record: Record<string, unknown>; label: string }[] = [];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let data: unknown;
    try { data = JSON.parse(trimmed); } catch { return { items: [], problems: [`${source}: this is not valid JSON`] }; }
    const list = Array.isArray(data) ? data : (normalizeKeys(data)?.items ?? normalizeKeys(data)?.vulnerabilities);
    if (!Array.isArray(list)) return { items: [], problems: [`${source}: no list of items found`] };
    if (!list.length) return { items: [], problems: [`${source}: no items in this file`] };
    list.forEach((entry, i) => {
      const record = normalizeKeys(entry);
      if (record) records.push({ record, label: `${source}, item ${i + 1}` });
      else problems.push(`${source}, item ${i + 1}: not a record`);
    });
  } else {
    const rows = splitCsv(clean);
    const header = (rows[0] ?? []).map(norm);
    const known = new Set(Object.values(ALIASES).flat());
    if (!header.some((h) => known.has(h))) {
      return { items: [], problems: [`${source}: the first line must name the columns (${COLUMNS})`] };
    }
    // The three columns every row needs. Without one of them no row can be read: say it once, not for every row.
    const missing = (["cve", "pkg", "fixedVersion"] as const).filter((f) => !header.some((h) => ALIASES[f].includes(h)));
    if (missing.length) {
      const names = { cve: "cve", pkg: "package", fixedVersion: "fixed_version" };
      return { items: [], problems: [`${source}: no column for ${missing.map((f) => names[f]).join(" and ")}. The columns here are: ${header.filter(Boolean).slice(0, 8).join(", ")}`] };
    }
    // Only the column names: nothing was read, so nothing is safe (validation #61/7).
    if (!rows.slice(1).some((cells) => cells.some((c) => c.trim()))) return { items: [], problems: [`${source}: no rows in this file, only the column names`] };
    rows.slice(1).forEach((cells, i) => {
      const record: Record<string, unknown> = Object.create(null);
      header.forEach((h, c) => { if (h && cells[c] !== undefined) record[h] = cells[c]; });
      records.push({ record, label: `${source}, row ${i + 2}` });
    });
  }

  if (records.length > MAX_ROWS) {
    problems.push(`${source}: only the first ${MAX_ROWS} rows were read`);
    records = records.slice(0, MAX_ROWS);
  }

  const items: AdvisoryItem[] = [];
  const seen = new Set<string>();
  for (const { record, label } of records) {
    const item = toItem(record, label, source, problems);
    if (!item) continue;
    const key = `${item.cve}|${item.pkg.toLowerCase()}|${item.fixedVersion}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return { items, problems };
}

/** Joins several files into one result and drops repeats across files. */
export function mergeAdvisories(results: ParseResult[]): ParseResult {
  const items: AdvisoryItem[] = [];
  const seen = new Set<string>();
  for (const r of results) {
    for (const item of r.items) {
      const key = `${item.cve}|${item.pkg.toLowerCase()}|${item.fixedVersion}`;
      if (!seen.has(key)) { seen.add(key); items.push(item); }
    }
  }
  return { items, problems: results.flatMap((r) => r.problems) };
}
