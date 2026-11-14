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
  /** Where a package lives, when the file says so: "npm" in a GitHub advisory. Not used to match servers. */
  ecosystem?: string;
  /**
   * The GitHub advisory ids (GHSA-xxxx-xxxx-xxxx) that the FILE names anywhere, in any format (a column, a title, a link, a mail line). Not used to match servers.
   * A file that names one is a GitHub-advisory notice, so the GHSA record in OSV is the same source and cannot confirm it (validation #119, F4).
   */
  ghsa?: string[];
  /**
   * The other advisory record ids that the FILE names (PYSEC-, RUSTSEC-, GO-, OSV-). Not used to match servers.
   * A record whose id the notice names is the notice itself, so only a different record can confirm it (FUTURE row 34).
   */
  named?: string[];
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
const ECOSYSTEM = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,29}$/;
const CVE_IN_TEXT = /CVE-\d{4}-\d{4,7}/i;
/** A GitHub advisory id in free text. The letters are the ones GitHub uses. */
const GHSA_IN_TEXT = /\bGHSA(?:-[2-9cfghjmpqrvwx]{4}){3}\b/gi;
const MAX_GHSA = 20;
/** The other record ids (Python, Rust, Go, OSV's own) in free text: the family, the year and the number. */
const NAMED_IN_TEXT = /\b(?:PYSEC-\d{4}-\d{1,6}|RUSTSEC-\d{4}-\d{4}|GO-\d{4}-\d{4,6}|OSV-\d{4}-\d{1,6})\b/gi;

/** The GitHub advisory ids that a text names, in the canonical form ("GHSA" in capitals, the rest in lower case). No ids: an empty list. */
export const ghsaIdsIn = (text: string): string[] =>
  [...new Set((text.match(GHSA_IN_TEXT) ?? []).map((id) => `GHSA${id.slice(4).toLowerCase()}`))].slice(0, MAX_GHSA);

/** The other record ids that a text names, in capitals. No ids: an empty list. */
export const namedIdsIn = (text: string): string[] =>
  [...new Set((text.match(NAMED_IN_TEXT) ?? []).map((id) => id.toUpperCase()))].slice(0, MAX_GHSA);

const ALIASES: Record<keyof Omit<AdvisoryItem, "source" | "ecosystem" | "ghsa" | "named">, string[]> = {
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
  const ecosystem = typeof record.ecosystem === "string" ? record.ecosystem.trim() : "";
  return {
    cve, pkg, fixedVersion,
    severity: toSeverity(pick(record, "severity")),
    title: pick(record, "title").slice(0, 200),
    source,
    ...(ECOSYSTEM.test(ecosystem) ? { ecosystem } : {}),
  };
}

const str = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");

/**
 * A GitHub security advisory (GHSA format, as the API or the advisory page gives it): one CVE number and one summary at the top,
 * and a list of `vulnerabilities`, each with a `package` (name and ecosystem) and a `first_patched_version`. One row per package.
 * Null when the entry is not of this shape. A package with no patched version gets no row: the row reader says so (no fixed version).
 */
function advisoryRecords(entry: Record<string, unknown>): Record<string, unknown>[] | null {
  const vulns = entry.vulnerabilities;
  if (!Array.isArray(vulns) || !vulns.some((v) => normalizeKeys(v)?.package && typeof normalizeKeys(v)?.package === "object")) return null;
  const fromIds = (Array.isArray(entry.identifiers) ? entry.identifiers : []).map((i) => normalizeKeys(i)).find((i) => str(i?.type).toUpperCase() === "CVE");
  const cve = str(entry.cve_id) || str(fromIds?.value);
  return vulns.slice(0, MAX_ROWS).flatMap((v): Record<string, unknown>[] => {
    const vuln = normalizeKeys(v);
    const pkg = normalizeKeys(vuln?.package);
    if (!vuln || !pkg) return [];
    const patched = typeof vuln.first_patched_version === "object" ? normalizeKeys(vuln.first_patched_version)?.identifier : vuln.first_patched_version;
    const record: Record<string, unknown> = Object.create(null);
    Object.assign(record, { cve, package: str(pkg.name), fixed_version: str(patched), severity: str(entry.severity), title: str(entry.summary), ecosystem: str(pkg.ecosystem) });
    return [record];
  });
}

/** "Windows 10 Version 1607 for x64-based Systems" is one product for us: windows. The versions and the bit sizes are the same flaw. */
function microsoftProduct(product: string): string {
  const p = product.trim().toLowerCase();
  if (/^windows\b/.test(p)) return "windows";
  if (/^(microsoft )?office\b/.test(p)) return "office";
  return p.replace(/^microsoft\s+/, "").replace(/\s+/g, "-").replace(/[^a-z0-9@._+/-]/g, "").replace(/^[^a-z0-9@]+/, "").slice(0, 100);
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

// A Microsoft security update export: Product, Max Severity, Article (the KB number) and Details (the CVE number). It has no version column.
const MICROSOFT = ["product", "article", "details"];
const KNOWN = new Set(Object.values(ALIASES).flat());

/**
 * The first line of a CSV names the columns we read: it is a table for the table reader, not free text (#253).
 * Exact rule: at least two of its cells are column names we know (or it is a Microsoft export). One word that is
 * also a column name ("Description", "Name") is a heading of prose, not a table.
 */
export function namesColumns(text: string): boolean {
  const header = (splitCsv(text)[0] ?? []).map(norm);
  return MICROSOFT.every((h) => header.includes(h)) || header.filter((h) => KNOWN.has(h)).length >= 2;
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
    const top = Array.isArray(data) ? null : normalizeKeys(data);
    // One GitHub advisory is an object, a list of them is an array: both are read (validation, Goal 20).
    const list = Array.isArray(data) ? data : top && advisoryRecords(top) ? [data] : (top?.items ?? top?.vulnerabilities);
    if (!Array.isArray(list)) return { items: [], problems: [`${source}: no list of items found`] };
    if (!list.length) return { items: [], problems: [`${source}: no items in this file`] };
    list.forEach((entry, i) => {
      const record = normalizeKeys(entry);
      const advisory = record && advisoryRecords(record);
      if (record && advisory) advisory.forEach((r, j) => records.push({ record: r, label: `${source}, ${str(record.ghsa_id) || `advisory ${i + 1}`}, package ${j + 1}` }));
      else if (record) records.push({ record, label: `${source}, item ${i + 1}` });
      else problems.push(`${source}, item ${i + 1}: not a record`);
    });
  } else {
    const rows = splitCsv(clean);
    const header = (rows[0] ?? []).map(norm);
    const microsoft = MICROSOFT.every((h) => header.includes(h));
    if (!microsoft && !header.some((h) => KNOWN.has(h))) {
      return { items: [], problems: [`${source}: the first line must name the columns (${COLUMNS})`] };
    }
    // The three columns every row needs. Without one of them no row can be read: say it once, not for every row.
    const missing = (["cve", "pkg", "fixedVersion"] as const).filter((f) => !microsoft && !header.some((h) => ALIASES[f].includes(h)));
    if (missing.length) {
      const names = { cve: "cve", pkg: "package", fixedVersion: "fixed_version" };
      return { items: [], problems: [`${source}: no column for ${missing.map((f) => names[f]).join(" and ")}. The columns here are: ${header.filter(Boolean).slice(0, 8).join(", ")}`] };
    }
    // Only the column names: nothing was read, so nothing is safe (validation #61/7).
    if (!rows.slice(1).some((cells) => cells.some((c) => c.trim()))) return { items: [], problems: [`${source}: no rows in this file, only the column names`] };
    rows.slice(1).forEach((cells, i) => {
      const record: Record<string, unknown> = Object.create(null);
      header.forEach((h, c) => { if (h && cells[c] !== undefined) record[h] = cells[c]; });
      if (microsoft) {
        const kb = str(record.article).replace(/^KB/i, "");
        record.cve = CVE_IN_TEXT.exec(str(record.details))?.[0] ?? "";
        record.package = microsoftProduct(str(record.product));
        record.severity = str(record.max_severity);
        record.fixed_version = /^\d+$/.test(kb) ? kb : "0"; // no KB number: no version, as for a notice that names none. The scanner decides.
        record.title = [str(record.impact), /^\d+$/.test(kb) ? `KB${kb}` : ""].filter(Boolean).join(", ");
      }
      records.push({ record, label: `${source}, row ${i + 2}` });
    });
  }

  if (records.length > MAX_ROWS) {
    problems.push(`${source}: only the first ${MAX_ROWS} rows were read`);
    records = records.slice(0, MAX_ROWS);
  }

  const items: AdvisoryItem[] = [];
  const seen = new Set<string>();
  // The ids come from the text of the whole file, not from a column: a GitHub advisory retyped as a table has no ecosystem column but keeps its id.
  const ghsa = ghsaIdsIn(clean), named = namedIdsIn(clean);
  for (const { record, label } of records) {
    const item = toItem(record, label, source, problems);
    if (!item) continue;
    if (ghsa.length) item.ghsa = ghsa;
    if (named.length) item.named = named;
    const key = `${item.cve}|${item.pkg.toLowerCase()}|${item.fixedVersion}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return { items, problems };
}

/** Joins several files into one result and drops repeats across files. A repeat keeps what either copy knew of the records: the ecosystem and the advisory ids. */
export function mergeAdvisories(results: ParseResult[]): ParseResult {
  const items = new Map<string, AdvisoryItem>();
  for (const r of results) {
    for (const item of r.items) {
      const key = `${item.cve}|${item.pkg.toLowerCase()}|${item.fixedVersion}`;
      const had = items.get(key);
      if (!had) { items.set(key, item); continue; }
      const ghsa = [...new Set([...(had.ghsa ?? []), ...(item.ghsa ?? [])])].slice(0, MAX_GHSA);
      const named = [...new Set([...(had.named ?? []), ...(item.named ?? [])])].slice(0, MAX_GHSA);
      items.set(key, { ...had, ...(had.ecosystem || !item.ecosystem ? {} : { ecosystem: item.ecosystem }), ...(ghsa.length ? { ghsa } : {}), ...(named.length ? { named } : {}) });
    }
  }
  return { items: [...items.values()], problems: results.flatMap((r) => r.problems) };
}
