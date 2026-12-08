// The open-source scanner (Goal 29, Issue #167): Trivy runs on a lab server through the fixed Systems Manager command `scan-oss`
// and prints one line for each asked CVE that is open there. This file reads those lines. Pure: no network, no file system.
// A scan that did not see an operating system package list, or that printed no "oss-scanned" line, is NOT a clean server: it is an error.

import type { AdvisoryItem, Severity } from "./advisory.ts";
import { matchFindings, type Finding } from "./lab.ts";
import type { MatchResult } from "./match.ts";

export interface OssScan {
  /** All open vulnerabilities that Trivy found on the server, asked for or not. Like the finding count of Amazon Inspector. */
  total: number;
  /** One row for each asked CVE that is open on the server. `server` is filled in by the caller. */
  rows: Omit<Finding, "server">[];
  /** Findings the answer left out: a scan with no CVE asked prints at most 200 rows and says how many more there were (`oss-capped N`). 0 when none. */
  capped: number;
  /** The scanner's own totals for the whole server (Goal H, #551), or null when the answer has no usable totals line: that is "not read", never 0. */
  counts: OssCounts | null;
  /** Goal R (#605): set when the server put the findings on the CISA list FIRST (`oss-order cisa N`, N rows of the list are on it). Absent: rating order only. */
  cisaFirst?: number;
  /** A page read with an Offset (`oss-offset N`): it does not start the list, so it claims nothing about what is before it. */
  laterPage?: true;
  /** Finding rows this answer printed (the rows above merge several packages of one CVE). */
  printed: number;
}

/** What the scanner found on the whole server, once for each CVE and package, whatever the answer holds (`oss-counts` line). */
export interface OssCounts { distinct: number; critical: number; high: number; medium: number; low: number; unknown: number; withFix: number; noFix: number; cves: number }

const SEVERITY: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low" };
const CVE = /^CVE-\d{4}-\d{4,7}$/;
const VERSION = /^[\w.:~+-]+$/;

/** The package version as Amazon Inspector writes it: epoch:version-release. Trivy leaves out an epoch of 0. */
export const withEpoch = (v: string): string => (/^\d+:/.test(v) ? v : `0:${v}`);

/**
 * Reads the answer of the scan command. Throws when the answer says the scan failed or never saw a package list:
 * the caller must not take that for "no finding".
 */
export function parseOss(output: string): OssScan {
  const lines = output.split("\n").map((l) => l.trim());
  const failed = lines.find((l) => l.startsWith("oss-error"));
  if (failed) throw new Error(`The scan on the server failed (${failed.slice("oss-error".length).trim().slice(0, 120) || "no reason given"}).`);
  const seen = lines.map((l) => /^oss-scanned (\d+) (\d+)$/.exec(l)).find((m) => m);
  if (!seen) throw new Error("The scan on the server gave no answer that could be read.");
  if (Number(seen[1]) < 1) throw new Error("The scan saw no operating system package list on the server. That is not an all-clear.");
  // The end line carries the number of rows printed. Output that Systems Manager cut short has no end line, or a count that is too high.
  const end = lines.map((l) => /^oss-end (\d+)$/.exec(l)).find((m) => m);
  const printed = lines.filter((l) => l.startsWith("oss-finding ")).length;
  if (!end) throw new Error("The scan answer was cut short (no end line). That is not an all-clear.");
  if (Number(end[1]) !== printed) throw new Error(`The scan answer was cut short (${printed} of ${end[1]} rows). That is not an all-clear.`);
  // One row for each CVE; several packages of one CVE go into one row (a CVE can name two packages).
  const byCve = new Map<string, Omit<Finding, "server">>();
  for (const line of lines) {
    const m = /^oss-finding (\S+) (\S+) (\S+) (\S+) (\S+)$/.exec(line);
    if (!m) continue;
    const [, cve, sev, name, installed, fixed] = m;
    if (!CVE.test(cve)) continue;
    const row = byCve.get(cve) ?? { cve, severity: SEVERITY[sev] ?? "unknown", packages: [] };
    // A finding with no fixed version is still a finding; it has no package with a fix, like an Inspector finding with no fixedInVersion.
    if (fixed !== "-" && VERSION.test(fixed) && VERSION.test(installed) && /^[\d:]/.test(fixed)) row.packages.push({ name, installed: withEpoch(installed), fixed: withEpoch(fixed) });
    else if (fixed === "-") { row.unfixedPackages ??= []; if (!row.unfixedPackages.includes(name)) row.unfixedPackages.push(name); }
    byCve.set(cve, row);
  }
  const cap = lines.map((l) => /^oss-capped (\d+)$/.exec(l)).find((m) => m);
  const order = lines.map((l) => /^oss-order cisa (\d{1,6})$/.exec(l)).find((m) => m);
  const later = lines.some((l) => /^oss-offset [1-9]\d{0,5}$/.test(l));
  return { total: Number(seen[2]), rows: [...byCve.values()], capped: cap ? Number(cap[1]) : 0, counts: readCounts(lines, Number(seen[2])), printed, ...(later ? { laterPage: true as const } : order ? { cisaFirst: Number(order[1]) } : {}) };
}

/** The `oss-counts` line, or null when it is missing or does not add up (the totals are then "not read"). */
function readCounts(lines: string[], total: number): OssCounts | null {
  const m = lines.map((l) => /^oss-counts((?: \d{1,9}){9})$/.exec(l)).find((x) => x);
  if (!m) return null;
  const [distinct, critical, high, medium, low, unknown, withFix, noFix, cves] = m[1].trim().split(" ").map(Number);
  const ok = critical + high + medium + low + unknown === distinct && withFix + noFix === distinct && cves <= distinct && distinct <= total;
  return ok ? { distinct, critical, high, medium, low, unknown, withFix, noFix, cves } : null;
}

const n = (x: number): string => x.toLocaleString("en-GB");
/** Goal R (#605): what the cut can have left out. The server puts the CISA list first only when it could read the list. */
const cutWords = ({ cisaFirst, laterPage, printed }: Pick<OssScan, "cisaFirst" | "laterPage" | "printed">): string =>
  laterPage
    ? "This is a later page of a scan, not its start, so rows that attackers use may be in the pages before it."
    : cisaFirst === undefined
    ? "The CISA list was not used to pick these rows, so a flaw that attackers use may be among those left out."
    : cisaFirst > printed
      ? `${n(cisaFirst)} rows are on the CISA list of flaws that attackers use; this answer holds only the first ${n(printed)}, by rating. EPSS was not used for this cut.`
      : `${cisaFirst ? `All ${n(cisaFirst)} rows on the CISA list of flaws that attackers use are in this answer.` : "No row is on the CISA list of flaws that attackers use."} The other rows are by rating; EPSS was not used for this cut.`;

/** One plain sentence for the page: what the scanner found on the server, and how much of it this answer holds. A count that was not read says so. */
export function scanCoverage(scan: Pick<OssScan, "counts" | "printed" | "cisaFirst" | "laterPage">): string {
  const c = scan.counts;
  if (!c) return "The scanner's totals were not read, so how many findings this answer leaves out is not known.";
  const left = Math.max(0, c.distinct - scan.printed);
  const all = `The scanner found ${n(c.distinct)} findings (${n(c.cves)} different CVE numbers): ${n(c.critical)} critical, ${n(c.high)} high, ${n(c.medium)} medium, ${n(c.low)} low${c.unknown ? `, ${n(c.unknown)} unknown` : ""}; ${n(c.withFix)} have a fix and ${n(c.noFix)} have none. This answer holds ${n(scan.printed)} of them${left ? `; ${n(left)} are not in it` : ""}.`;
  return left ? `${all} ${cutWords(scan)}` : all;
}

/** The `Cves` parameter of the command: at most 60 CVE numbers (a row is about 100 characters and Systems Manager keeps 24,000) in one run. Anything that is not a CVE number is dropped. */
export function cveChunks(cves: string[], size = 60): string[][] {
  const ok = [...new Set(cves.map((c) => c.toUpperCase()).filter((c) => CVE.test(c)))];
  const out: string[][] = [];
  for (let i = 0; i < ok.length; i += size) out.push(ok.slice(i, i + size));
  return out;
}

/**
 * Reads the public CISA list of flaws that attackers use. Throws when the list is empty or ANY entry is not a CVE number with an add date:
 * a bad feed must be "unreadable" (every CVE is then "unknown", treated as critical), never "not exploited".
 */
export function parseCisaList(body: unknown): Map<string, string> {
  const list = (body as { vulnerabilities?: unknown } | null)?.vulnerabilities;
  if (!Array.isArray(list) || !list.length) throw new Error("CISA list: empty");
  const out = new Map<string, string>();
  for (const v of list as { cveID?: unknown; dateAdded?: unknown }[]) {
    if (!v || typeof v.cveID !== "string" || typeof v.dateAdded !== "string" || !CVE.test(v.cveID) || !/^\d{4}-\d{2}-\d{2}/.test(v.dateAdded)) throw new Error("CISA list: malformed entry");
    out.set(v.cveID, v.dateAdded.slice(0, 10));
  }
  return out;
}

/** The scanner's own name, as the page says it (Goal C, milestone 3): the "source" of a row that a scan made. */
export const SCANNER_SOURCE = "Trivy (open source)";

/** What a row says for a finding that has no package with a fixed version: the scan names none (`parseOss` keeps only packages with a fix). */
export const NO_PACKAGE = "package not named by the scan";

/**
 * A scan is a notice with no notice file (Goal C, milestone 3): one advisory row for each CVE, in the shape the notice page already reads,
 * so `matchFindings` makes the same fix groups from it. The scanner decides who is affected, so no version maths is done here.
 * One row for each CVE (several servers or packages of one CVE are one row); the row names the shortest package, as `matchFindings` does.
 * A finding with no fix names no package: its row says so, with its CVE, and goes to "needs a person".
 */
export function itemsFromFindings(findings: Omit<Finding, "server">[], source: string = SCANNER_SOURCE): AdvisoryItem[] {
  const byCve = new Map<string, AdvisoryItem>();
  for (const f of findings) {
    const lead = [...f.packages].sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name))[0];
    const next: AdvisoryItem = { cve: f.cve, pkg: lead?.name ?? f.unfixedPackages?.[0] ?? `${NO_PACKAGE} (${f.cve})`, fixedVersion: lead?.fixed ?? "", severity: f.severity, title: "", source };
    const open = byCve.get(f.cve);
    // A CVE that one server can fix and another cannot is a row that can be fixed.
    if (!open || (!open.fixedVersion && next.fixedVersion)) byCve.set(f.cve, next);
  }
  return [...byCve.values()];
}

/** The sample server that a scan answer is read as: the answer names none (the bridge adds the server in the lab). */
export const SCAN_SERVER = "lab-web-1";

/** Sample data: does this text look like the answer of the scan command? */
export const isScan = (text: string): boolean => text.trimStart().startsWith("oss-");

/**
 * Sample data (Goal C, milestone 3): a scan answer as a match, the way the lab makes one from its scanner's findings.
 * Throws the scan reader's own words when the scan failed or was cut short: that is never "no finding".
 */
export function matchScan(text: string): { items: AdvisoryItem[]; match: MatchResult; coverage: string } {
  const scan = parseOss(text);
  const items = itemsFromFindings(scan.rows);
  return { items, match: matchFindings(items, scan.rows.map((r) => ({ ...r, server: SCAN_SERVER }))), coverage: scanCoverage(scan) };
}

/** Sample data: a scan answer is read alone, and its record is too. */
export const SCAN_ALONE = "A scan answer is read alone. Drop it by itself, on sample data.";

// ---------- Goal H, milestone 2 (#551): every row, page by page ----------
/** At most this many rows in a merged answer (about 100 characters each: 200 KB, under the 256 KB limit of the console). */
export const SCAN_ROW_CEILING = 2000;
/** And at most this many bytes of rows: a row of long names must not push the merged answer over the console's 256 KB limit. */
export const SCAN_BYTE_CEILING = 200_000;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Joins the pages of one scan (the `scan-oss` document with an `Offset`, 200 rows a page) into ONE answer that `parseOss` reads.
 * A page that failed or was cut short throws (never "no more findings"). Pages of different scans do not mix: the totals must be
 * the same on every page and no row may come twice, else the server changed between pages and the scan must run again.
 * Rows over `ceiling`, and the rows the last page left out, are counted in `oss-capped`: nothing is dropped without a number.
 */
export function mergeScanPages(pages: string[], ceiling: number = SCAN_ROW_CEILING, byteCeiling: number = SCAN_BYTE_CEILING): string {
  if (!pages.length) throw new Error("No scan page to merge.");
  const parsed = pages.map((p) => parseOss(p));
  const first = parsed[0];
  const rows: string[] = [];
  const seen = new Set<string>();
  // The server scans again for every page. The same totals do not prove the same list (one finding out and one in), so every page names
  // the whole list by a digest and all must agree; several pages without one cannot be trusted.
  const digestOf = (p: string) => /^oss-digest ([0-9a-f]{16,64})$/m.exec(p.split("\n").map((l) => l.trim()).join("\n"))?.[1];
  const digest = digestOf(pages[0]);
  const orderOf = (p: string) => /^oss-order .+$/m.exec(p.split("\n").map((l) => l.trim()).join("\n"))?.[0];
  // Only a merge that begins with the first page of the list may carry its order.
  const laterLine = /^oss-offset \d+$/m.exec(pages[0].split("\n").map((l) => l.trim()).join("\n"))?.[0];
  const order = parsed[0].laterPage ? undefined : orderOf(pages[0]);
  if (pages.length > 1 && !digest) throw new Error("A scan page names no digest of the list, so pages cannot be told to be one scan. Scan again.");
  // Ordered pages say where they start, so a page that is missing in between is seen: only an unbroken run may speak for the list.
  const startOf = (p: string) => Number(/^oss-offset (\d+)$/m.exec(p.split("\n").map((l) => l.trim()).join("\n"))?.[1] ?? 0);
  let next = startOf(pages[0]);
  pages.forEach((p, i) => {
    if (orderOf(pages[0]) && startOf(p) !== next) throw new Error("The pages of the scan do not follow one another (a page is missing or twice). Scan again.");
    next += p.split("\n").filter((l) => l.trim().startsWith("oss-finding ")).length;
    if (orderOf(p) !== orderOf(pages[0])) throw new Error("The pages of the scan do not belong together (the order differs). Scan again.");
    if (digestOf(p) !== digest) throw new Error("The pages of the scan do not belong together (the lists differ). Scan again.");
    if (parsed[i].total !== first.total || !same(parsed[i].counts, first.counts)) throw new Error("The pages of the scan do not belong together (the totals differ). Scan again.");
    for (const line of p.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("oss-finding "))) {
      if (seen.has(line)) throw new Error("The pages of the scan overlap (a row came twice): the server changed between pages. Scan again.");
      seen.add(line); rows.push(line);
    }
    if (i < pages.length - 1 && !parsed[i].capped) throw new Error("A scan page that has no more rows is followed by another page. Scan again.");
  });
  const head = /^oss-scanned \d+ \d+$/m.exec(pages[0].split("\n").map((l) => l.trim()).join("\n"))![0];
  let bytes = 0;
  const kept: string[] = [];
  for (const r of rows) {
    bytes += r.length + 1;
    if (kept.length >= ceiling || bytes > byteCeiling) break;
    kept.push(r);
  }
  const left = parsed[parsed.length - 1].capped + (rows.length - kept.length);
  const c = first.counts;
  return [
    head,
    ...(digest ? [`oss-digest ${digest}`] : []),
    ...(order ? [order] : []),
    ...(parsed[0].laterPage && laterLine ? [laterLine] : []), // the merged answer is still not the start of the list
    ...(c ? [`oss-counts ${c.distinct} ${c.critical} ${c.high} ${c.medium} ${c.low} ${c.unknown} ${c.withFix} ${c.noFix} ${c.cves}`] : []),
    ...kept, ...(left ? [`oss-capped ${left}`] : []), `oss-end ${kept.length}`,
  ].join("\n") + "\n";
}
