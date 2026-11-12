// Container images (Goal 12): what a scan of this lab's own images says, in plain words. Pure logic.
// The bridge lists the images of this lab's ECR repo and runs Trivy (read-only) on each. Nothing here talks to AWS.
// A scan that failed is never a clean image: it says "could not be scanned".

import { plural } from "./plural.ts";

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
export interface VulnPackage { name: string; installed: string; fixed: string; count: number; worst: Sev }

/** One image of this lab's repo, as the card shows it. No account number, no registry address. */
export interface ImageScan {
  tag: string;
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
}

const zero = (): Record<Sev, number> => ({ CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 });

/** The most severe of two. */
const worse = (a: Sev, b: Sev): Sev => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

/** Reads one Trivy report. A report with no `Results` at all is not read: that is a scan that did not run, not an image with no finding. */
export function readTrivy(report: TrivyReport | null | undefined, tag: string, digest: string, pushed: string): ImageScan {
  const base = { tag, digest: digest.replace(/^sha256:/, "").slice(0, 12), pushed };
  if (!report || typeof report !== "object" || !report.Metadata?.OS?.Name) {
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
      if (!cur) byPkg.set(key, { name: v.PkgName ?? "?", installed: v.InstalledVersion ?? "", fixed, count: 1, worst: s });
      else {
        cur.count++; cur.worst = worse(cur.worst, s);
        // The version that fixes all of them is the highest one named; a string order is enough to show one (the proof compares versions properly).
        if (fixed && fixed > cur.fixed) cur.fixed = fixed;
      }
    }
  }
  const packages = [...byPkg.values()].sort((a, b) => ORDER.indexOf(a.worst) - ORDER.indexOf(b.worst) || b.count - a.count || a.name.localeCompare(b.name));
  const os = report.Metadata.OS.Name.replace(/\s*\(.*\)\s*$/, "");
  const family = report.Metadata.OS.Family === "amazon" ? "Amazon Linux " : "";
  return { ...base, os: `${family}${os}`.trim(), scanned: true, counts, total: ORDER.reduce((n, k) => n + counts[k], 0), packages };
}

/** The images that hold a library, by name (a part of the name is enough: "ssl" finds openssl-libs). Only images that were scanned can answer. */
export function holding(images: ImageScan[], library: string): { image: ImageScan; packages: VulnPackage[] }[] {
  const q = library.trim().toLowerCase();
  if (!q) return [];
  return images.filter((i) => i.scanned).map((image) => ({ image, packages: image.packages.filter((p) => p.name.toLowerCase().includes(q)) })).filter((h) => h.packages.length);
}

/** What the page shows when a check ran: one line, in plain words. A scan that failed is named; it is never counted as clean. */
export function containerSummary(images: ImageScan[], otherRepos: number): string {
  if (!images.length) return `This lab has no sample images yet.${otherRepos ? ` ${plural(otherRepos, "other repo")} ${otherRepos === 1 ? "is" : "are"} not scanned.` : ""}`;
  const ok = images.filter((i) => i.scanned), bad = images.filter((i) => !i.scanned), open = ok.filter((i) => i.total > 0);
  const parts = [`${plural(images.length, "image")} in this lab's repo.`];
  if (open.length) parts.push(`${plural(open.length, "image")} ${open.length === 1 ? "has" : "have"} known vulnerabilities: ${open.map((i) => `${i.tag} (${i.total}${i.counts.CRITICAL ? `, ${i.counts.CRITICAL} critical` : ""})`).join(", ")}.`);
  if (ok.length - open.length > 0) parts.push(`Trivy found no known vulnerability in ${plural(ok.length - open.length, "image")} (one source; not an all-clear yet).`);
  if (bad.length) parts.push(`${plural(bad.length, "image")} could not be scanned: ${bad.map((i) => i.tag).join(", ")}. That is not an all-clear.`);
  if (otherRepos) parts.push(`${plural(otherRepos, "other repo")} ${otherRepos === 1 ? "is" : "are"} not scanned here.`);
  return parts.join(" ");
}
