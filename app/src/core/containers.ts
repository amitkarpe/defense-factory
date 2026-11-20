// Container images (Goal 12): what a scan of this lab's own images says, in plain words. Pure logic.
// The bridge lists the images of this lab's ECR repo and runs Trivy (read-only) on each. Nothing here talks to AWS.
// A scan that failed is never a clean image: it says "could not be scanned".

import { plural } from "./plural.ts";
import { compareVersionRelease, parseEvr, stricter } from "./rpm.ts";

export type Sev = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";
const ORDER: Sev[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"];
const sev = (s: unknown): Sev => (ORDER as string[]).includes(String(s).toUpperCase()) ? String(s).toUpperCase() as Sev : "UNKNOWN";

/** The parts of Trivy's JSON report that this project reads. */
export interface TrivyReport {
  Metadata?: { OS?: { Family?: string; Name?: string } };
  Results?: { Vulnerabilities?: { VulnerabilityID?: string; PkgName?: string; InstalledVersion?: string; FixedVersion?: string; Severity?: string }[] | null;
    Packages?: { Name?: string; Version?: string; Release?: string; Epoch?: number }[] | null }[] | null;
}

/** One library with at least one known vulnerability: what is installed, the version that fixes it (when there is one), and how many. */
export interface VulnPackage { name: string; installed: string; fixed: string; count: number; worst: Sev;
  /** The CVE numbers of this library's findings: the key to the Amazon Linux advisories (the second source of the proof). */
  cves?: string[] }

/** One image of this lab's repo, as the card shows it. No account number, no registry address. */
export interface ImageScan {
  tag: string;
  /** Who read the image. Absent means Trivy (the lab's own repository, Goal 12). "Inspector": Amazon Inspector's ECR findings (Goal E). */
  source?: "Trivy" | "Inspector";
  /** The first 12 characters of the image digest. */
  digest: string;
  pushed: string;
  /** For example "Amazon Linux 2023". Empty when the scan could not read it. */
  os: string;
  /** True when Trivy read the image. False: the numbers below mean nothing. */
  scanned: boolean;
  error?: string;
  counts: Record<Sev, number>;
  total: number;
  packages: VulnPackage[];
  /** Every library of the image, name to "version-release". Only on a scan made for a proof (`--list-all-pkgs`). */
  installed?: Record<string, string>;
}

const zero = (): Record<Sev, number> => ({ CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 });

/** The most severe of two. */
const worse = (a: Sev, b: Sev): Sev => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

const DB_DAYS = 7;
/** Trivy's vulnerability database: its update date, and a problem when that is unknown, in the future or older than 7 days. Such a database is no source (Issue #136, F5). */
export function dbProblem(updatedAt: string | undefined, now = new Date()): { updated?: string; problem?: string } {
  const age = now.getTime() - Date.parse(updatedAt ?? "");
  if (!updatedAt || Number.isNaN(age) || age < -60 * 60_000) return { problem: "Trivy's vulnerability database has no readable date: it is no source." };
  if (age > DB_DAYS * 86_400_000) return { updated: updatedAt, problem: `Trivy's vulnerability database is ${Math.floor(age / 86_400_000)} days old: it is no source.` };
  return { updated: updatedAt };
}

/** A scan made with a database that is no source is "could not be scanned": it is not an image with no finding, and it is never offered for a rebuild. */
export function withDbCheck(scan: ImageScan, problem: string | undefined): ImageScan {
  return problem && scan.scanned ? { ...readTrivy(null, scan.tag, scan.digest, scan.pushed), error: problem } : scan;
}

/** Reads one Trivy report. A report with no `Results`, or no OS, is not read: that is a scan that did not run, not an image with no finding. */
export function readTrivy(report: TrivyReport | null | undefined, tag: string, digest: string, pushed: string, listed = false): ImageScan {
  const base = { tag, digest: digest.replace(/^sha256:/, "").slice(0, 12), pushed };
  // An OS name with no `Results` is a scan that saw no package list: it could not be scanned, it is not an image with no finding (Issue #136, F3).
  if (!report || typeof report !== "object" || !report.Metadata?.OS?.Name || !Array.isArray(report.Results) || report.Results.length === 0) {
    return { ...base, os: "", scanned: false, error: "The scan did not give an answer that could be read.", counts: zero(), total: 0, packages: [] };
  }
  const counts = zero(), byPkg = new Map<string, VulnPackage>();
  for (const r of report.Results ?? []) {
    for (const v of r.Vulnerabilities ?? []) {
      const s = sev(v.Severity);
      counts[s]++;
      const key = `${v.PkgName ?? "?"}|${v.InstalledVersion ?? ""}`;
      const cur = byPkg.get(key);
      const fixed = v.FixedVersion ?? "";
      if (!cur) byPkg.set(key, { name: v.PkgName ?? "?", installed: v.InstalledVersion ?? "", fixed, count: 1, worst: s, cves: v.VulnerabilityID ? [v.VulnerabilityID] : [] });
      else {
        cur.count++; cur.worst = worse(cur.worst, s);
        if (v.VulnerabilityID && !cur.cves!.includes(v.VulnerabilityID)) cur.cves!.push(v.VulnerabilityID);
        // The version that fixes all of them is the highest one named, by rpm version order, never by text order ("1.0.10-1" is higher than "1.0.9-1") (Issue #136, F4).
        if (fixed) cur.fixed = cur.fixed ? stricter(cur.fixed, fixed) : fixed;
      }
    }
  }
  const packages = [...byPkg.values()].sort((a, b) => ORDER.indexOf(a.worst) - ORDER.indexOf(b.worst) || b.count - a.count || a.name.localeCompare(b.name));
  const os = report.Metadata.OS.Name.replace(/\s*\(.*\)\s*$/, "");
  const family = report.Metadata.OS.Family === "amazon" ? "Amazon Linux " : "";
  const installed: Record<string, string> | undefined = listed
    ? Object.fromEntries((report.Results ?? []).flatMap((r) => (r.Packages ?? []).filter((x) => x.Name && x.Version).map((x) => [x.Name!, `${x.Epoch ? `${x.Epoch}:` : ""}${x.Version}${x.Release ? `-${x.Release}` : ""}`] as const))) : undefined;
  return { ...base, os: `${family}${os}`.trim(), scanned: true, counts, total: ORDER.reduce((n, k) => n + counts[k], 0), packages, ...(installed ? { installed } : {}) };
}

/** The images that hold a library, by name (a part of the name is enough: "ssl" finds openssl-libs). Only images that were scanned can answer. */
export function holding(images: ImageScan[], library: string): { image: ImageScan; packages: VulnPackage[] }[] {
  const q = library.trim().toLowerCase();
  if (!q) return [];
  return images.filter((i) => i.scanned).map((image) => ({ image, packages: image.packages.filter((p) => p.name.toLowerCase().includes(q)) })).filter((h) => h.packages.length);
}

/** What the page shows when a check ran: one line, in plain words. A scan that failed is named; it is never counted as clean. */
export function containerSummary(images: ImageScan[], otherRepos: number, proven: { tag: string; digest: string }[] = [], inspector: ImageScan[] = []): string {
  if (!images.length) return `This lab has no sample images yet.${otherRepos ? ` ${plural(otherRepos, "other repo")} ${otherRepos === 1 ? "is" : "are"} not scanned.` : ""}`;
  const ok = images.filter((i) => i.scanned), bad = images.filter((i) => !i.scanned), open = ok.filter((i) => i.total > 0);
  const parts = [`${plural(images.length, "image")} in this lab's repo.`];
  if (open.length) parts.push(`${plural(open.length, "image")} ${open.length === 1 ? "has" : "have"} known vulnerabilities: ${open.map((i) => `${i.tag} (${i.total}${i.counts.CRITICAL ? `, ${i.counts.CRITICAL} critical` : ""})`).join(", ")}.`);
  const clean = ok.filter((i) => i.total === 0), both = clean.filter((i) => proven.some((p) => p.tag === i.tag && p.digest === i.digest)), one = clean.filter((i) => !both.includes(i));
  if (both.length) parts.push(`Both checks agree (Trivy and the Amazon Linux advisories): ${both.map((i) => i.tag).join(", ")}.`);
  for (const src of ["Trivy", "Inspector"] as const) {
    const n = one.filter((i) => (i.source ?? "Trivy") === src).length;
    if (n) parts.push(`${src} found no known vulnerability in ${plural(n, "image")} (one source; not an all-clear yet).`);
  }
  if (bad.length) parts.push(`${plural(bad.length, "image")} could not be scanned: ${bad.map((i) => i.tag).join(", ")}. That is not an all-clear.`);
  // Goal E (#533): Amazon Inspector is a second source. What it finds, or cannot scan, is said here too, so the line never says "none" over it.
  const found = inspector.filter((i) => i.scanned && i.total > 0), unread = inspector.filter((i) => !i.scanned);
  if (found.length) parts.push(`Amazon Inspector found known vulnerabilities in ${plural(found.length, "image")}: ${found.map((i) => `${i.tag} (${i.total}${i.counts.CRITICAL ? `, ${i.counts.CRITICAL} critical` : ""})`).join(", ")}.`);
  if (unread.length) parts.push(`Amazon Inspector could not scan ${plural(unread.length, "image")}: ${unread.map((i) => i.tag).join(", ")}. That is not an all-clear.`);
  if (otherRepos) parts.push(`${plural(otherRepos, "other repo")} ${otherRepos === 1 ? "is" : "are"} not scanned here.`);
  return parts.join(" ");
}

// ---------- rebuild on the newest base, and the proof ----------

/** A base tag of the public Amazon Linux 2023 repository: "2023.12.20261109.0". Nothing else is ever put into a docker command. */
export const BASE_TAG = /^2023\.\d+\.\d{8}\.\d$/;
/** What a scan calls the OS of an image built on that base: "Amazon Linux 2023.12.20261109". */
export const baseOs = (base: string): string => `Amazon Linux ${base.split(".").slice(0, 3).join(".")}`;
/** The NEW tag of a rebuilt image. The old tag stays, so a person can go back. */
export const newTagOf = (tag: string, base: string): string => `${tag}-on-${base}`;

/** One image to rebuild: what was scanned (tag and the start of its digest), the new tag, and the base. */
export interface RebuildTarget { tag: string; digest: string; newTag: string; base: string; total: number }

/**
 * The images that can be rebuilt (Trivy-scanned: Inspector gives no exact base release, so its images are never offered here): scanned, with at least one known vulnerability, not on the newest base yet, not already a rebuild ("-on-"),
 * and the new tag is not taken. Without a readable newest base, nothing is offered.
 */
export function rebuildTargets(images: ImageScan[], base: string | undefined): RebuildTarget[] {
  if (!base || !BASE_TAG.test(base)) return [];
  return images.filter((i) => i.scanned && i.total > 0 && i.source !== "Inspector" && i.os !== baseOs(base) && !i.tag.includes("-on-") && newTagOf(i.tag, base).length <= 128 && !images.some((x) => x.tag === newTagOf(i.tag, base)))
    .map((i) => ({ tag: i.tag, digest: i.digest, newTag: newTagOf(i.tag, base), base, total: i.total }));
}

/** The text that the Approve covers: the exact images (by tag and digest) and the base. A changed set is refused. */
export const rebuildSetText = (targets: RebuildTarget[]): string => targets.map((t) => `${t.tag}|${t.digest}|${t.newTag}|${t.base}`).sort().join("\n");

/** One line for the audit log and the button. */
export function rebuildWhat(targets: RebuildTarget[]): string {
  if (!targets.length) return "No image to rebuild.";
  const base = targets[0].base;
  return `Rebuild ${plural(targets.length, "image")} on the newest Amazon Linux base (${base}): ${targets.map((t) => `${t.tag} as ${t.newTag}`).join(", ")}. Each old tag stays. Fixed commands, one image at a time, on this lab's own repo only.`;
}

export interface RebuildResult { tag: string; newTag: string; status: "waiting" | "building" | "rebuilt" | "failed" | "unknown" | "not-started"; note: string }

/**
 * One library of the old image, and what the two sources say about the new image.
 * "fixed": the new image has it at or above the version BOTH sources need, and the scan no longer lists it.
 * "gone": the library is not in the new image any more: not proof (it may be renamed). "one-source": only Trivy or only the Amazon Linux advisories named a fixed version.
 * "not-fixed": the scan still lists it, or it is below the fixed version. "unread": the new image could not be read.
 * "unclear": a version has no release or cannot be parsed: it cannot be proven, so it is never "fixed".
 */
export interface PackageRow { name: string; was: string; now: string; trivy: string; alas: string; advisory?: string; state: "fixed" | "gone" | "one-source" | "not-fixed" | "unread" | "unclear" }

const RPM_PART = /^[A-Za-z0-9._+~^]+$/;
/**
 * Is `now` at or above `need`? Full epoch:version-release, by the rpm rules. True or false when both can be read; undefined (not proven) when either has no version or no
 * release, or a character that rpm does not use. `needEpoch` is the highest epoch either source names; an installed package with no epoch has epoch 0 (Issue #136, F2).
 */
export function reaches(now: string, need: string, needEpoch = 0): boolean | undefined {
  const a = parseEvr(now), b = parseEvr(need);
  if (![a, b].every((e) => RPM_PART.test(e.version) && RPM_PART.test(e.release))) return undefined;
  if (needEpoch > 0 && a.epoch !== needEpoch) return a.epoch > needEpoch;
  return compareVersionRelease(a, b) >= 0;
}

/**
 * Compares an old scan and the scan of the rebuilt image, library by library. The second source is the Amazon Linux advisory (ALAS) for the CVE numbers of the library:
 * `alasOf(name, cve)` gives its fixed versions, or undefined when there is no fresh feed. The stricter (higher) version of the two sources is the one to reach.
 * A notice is never a source here. "Not listed any more" is not proof.
 */
export function packageRows(before: ImageScan, after: ImageScan, alasOf: ((name: string, cve: string) => string[]) | undefined, advisoryOf?: (name: string, cve: string) => string | undefined): PackageRow[] {
  return before.packages.map((p) => {
    const alasList = alasOf ? (p.cves ?? []).flatMap((c) => alasOf(p.name, c).map((v) => ({ v, cve: c }))) : [];
    const alas = alasList.reduce((a, b) => (stricter(a, b.v) === a ? a : b.v), alasList[0]?.v ?? "");
    const top = alasList.find((x) => x.v === alas);
    const advisory = top && advisoryOf ? advisoryOf(p.name, top.cve) : undefined;
    const row = { name: p.name, was: p.installed, trivy: p.fixed, alas, ...(advisory ? { advisory } : {}) };
    if (!after.scanned || !after.installed) return { ...row, now: "", state: "unread" as const };
    const now = after.installed[p.name] ?? "";
    if (!now) return { ...row, now, state: "gone" as const };
    if (after.packages.some((x) => x.name === p.name)) return { ...row, now, state: "not-fixed" as const };
    if (!p.fixed || !alas) return { ...row, now, state: "one-source" as const };
    const ok = reaches(now, stricter(p.fixed, alas), Math.max(parseEvr(p.fixed).epoch, parseEvr(alas).epoch));
    return { ...row, now, state: ok === undefined ? "unclear" as const : ok ? "fixed" as const : "not-fixed" as const };
  });
}

/** The rebuilt images whose proof held: both sources say every library is fixed, on the newest base. The card then says "Both checks agree" for them. */
export const provenImages = (p?: Pick<ContainerProof, "images">): { tag: string; digest: string }[] =>
  (p?.images ?? []).filter((i) => i.scanned && i.baseOk && i.rows.length > 0 && i.rows.every((r) => r.state === "fixed")).map((i) => ({ tag: i.newTag, digest: i.newDigest }));

/** What was proven for one rebuilt image. */
export interface ImageProof { tag: string; newTag: string; base: string; oldDigest: string; newDigest: string; before: number; after: number; scanned: boolean; baseNow: string; baseOk: boolean; rows: PackageRow[]; feed: string }

export interface ContainerProof { results: RebuildResult[]; images: ImageProof[]; startedAt: string; finishedAt: string; approver: string; approval: "HUMAN" | "TEST"; doer: string; reviewer: string }

/** The proof holds only when every approved image was rebuilt and, for each, the base is the newest one and EVERY library is "fixed" by both sources. */
export const containerProofOk = (p: Pick<ContainerProof, "results" | "images">): boolean =>
  p.results.length > 0 && p.results.every((r) => r.status === "rebuilt") && p.images.length === p.results.length
  && p.images.every((i) => i.scanned && i.baseOk && i.rows.length > 0 && i.rows.every((r) => r.state === "fixed"));

const libs = (n: number): string => `${n} ${n === 1 ? "library" : "libraries"}`;
const vulns = (n: number): string => `${n} other known ${n === 1 ? "vulnerability" : "vulnerabilities"}`;

const STATE_TEXT: Record<PackageRow["state"], string> = {
  fixed: "fixed", gone: "not in the new image any more (not proof: it may be renamed)", "one-source": "only one source names a fixed version (not proof)",
  "not-fixed": "not fixed", unread: "not read", unclear: "a version has no release or could not be read (not proof)",
};

/** The outcome line for the Audit tab and the page, in plain words. */
export function containerOutcome(p: Pick<ContainerProof, "results" | "images">): string {
  const made = p.results.filter((r) => r.status === "rebuilt").length;
  const head = `${made} of ${plural(p.results.length, "image")} rebuilt.${p.results.some((r) => r.status === "unknown" || r.status === "not-started") ? " Stopped." : ""}`;
  const parts = p.images.map((i) => {
    if (!i.scanned) return `${i.newTag}: the new image could not be scanned. Not proven: check again.`;
    if (!i.baseOk) return `${i.newTag}: its base is ${i.baseNow || "not read"}, not ${baseOs(i.base)}. Not proven.`;
    const open = i.rows.filter((r) => r.state !== "fixed");
    const left = i.after ? ` ${vulns(i.after)} left in the new image.` : " The new scan lists no known vulnerability.";
    if (!open.length) return `${i.newTag}: all ${libs(i.rows.length)} that had a finding are at or above the fixed version in Trivy and in the Amazon Linux advisories.${left}`;
    const by = [...new Set(open.map((r) => STATE_TEXT[r.state]))].join("; ");
    return `${i.newTag}: ${open.length} of ${libs(i.rows.length)} not proven (${by}).${left}`;
  });
  const failed = p.results.filter((r) => r.status === "failed" || r.status === "unknown" || r.status === "not-started").map((r) => `${r.tag}: ${r.note}`);
  return [head, ...parts, ...failed].join(" ");
}
