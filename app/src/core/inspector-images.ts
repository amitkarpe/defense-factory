// Goal E (Issue #533, milestone 1): what Amazon Inspector says about ONE image in an ECR repository, read into the same `ImageScan` that
// Trivy's report is read into (containers.ts). So the Containers card, `rebuildTargets` and `packageRows` work on it unchanged. Pure logic:
// the bridge makes the one read-only call (`ecr describe-image-scan-findings`); nothing here talks to AWS.
// A scan that is not complete, is cut short, or has a finding that cannot be read is "could not be scanned": it is never "no finding".

import { stricter } from "./rpm.ts";
import type { ImageScan, Sev, VulnPackage } from "./containers.ts";

/** The parts of the `describe-image-scan-findings` answer that this project reads (enhanced scanning, Inspector). */
export interface InspectorFinding {
  severity?: string;
  status?: string;
  packageVulnerabilityDetails?: {
    vulnerabilityId?: string;
    vulnerablePackages?: { name?: string; version?: string; release?: string; epoch?: number; fixedInVersion?: string }[] | null;
  } | null;
  resources?: { details?: { awsEcrContainerImage?: { platform?: string; imageHash?: string } } }[] | null;
}
export interface InspectorImageReport {
  imageScanStatus?: { status?: string; description?: string };
  imageScanFindings?: { enhancedFindings?: InspectorFinding[] | null; imageScanCompletedAt?: string } | null;
  /** Present when the answer has more pages: this reader got only the first, so it must not call the image clean or counted. */
  nextToken?: string | null;
}

/** Goal E: a clean image comes back from the registry with no `enhancedFindings` list at all, so the registry cannot tell "clean" from "never scanned".
 * Inspector's own API can: this is that second read (coverage of the repo plus ALL findings of the repo). The bridge makes both calls; both are read-only.
 * The findings are sorted to the image HERE, by the hash each finding carries (in whatever form: "sha256:<hex>" or bare hex), so a filter written in the wrong form can never
 * return "nothing" for an image that has findings. A finding that names no image hash cannot be placed, so the whole read is not counted. */
export interface InspectorSecondRead {
  coverage: { resourceId?: string; lastScannedAt?: string; scanStatus?: { statusCode?: string; reason?: string } }[] | null | undefined;
  findings: InspectorFinding[] | null | undefined;
}

/** Seen in the real lab (Goal E): an image of a SCAN_ON_PUSH repository whose push scan finished is "INACTIVE / SCAN_FREQUENCY_SCAN_ON_PUSH" in coverage, with a lastScannedAt,
 * even while it has 397 findings. So "scanned" is: a scan time, and a status of ACTIVE or that one reason. Any other INACTIVE reason (unsupported OS, too big...) is not scanned. */
const scannedOnce = (c: NonNullable<InspectorSecondRead["coverage"]>[number] | undefined): boolean => {
  const st = c?.scanStatus;
  return !!c?.lastScannedAt && !Number.isNaN(Date.parse(c.lastScannedAt)) && (st?.statusCode === "ACTIVE" || (st?.statusCode === "INACTIVE" && st.reason === "SCAN_FREQUENCY_SCAN_ON_PUSH"));
};

const ORDER: Sev[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"];
const zero = (): Record<Sev, number> => ({ CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 });
/** Inspector's INFORMATIONAL and UNTRIAGED are not a rating DF can act on: they count as UNKNOWN, never as low. */
const sevOf = (s: unknown): Sev => (ORDER as string[]).includes(String(s).toUpperCase()) ? (String(s).toUpperCase() as Sev) : "UNKNOWN";
const worse = (a: Sev, b: Sev): Sev => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b);

/** "AMAZON_LINUX_2023" to "Amazon Linux 2023". Anything else is not guessed: empty. */
export function osOf(platform: string | undefined): string {
  const m = /^AMAZON_LINUX_(\d+)$/.exec(platform ?? "");
  return m ? `Amazon Linux ${m[1]}` : "";
}

const failed = (base: Pick<ImageScan, "tag" | "digest" | "pushed">, error: string): ImageScan =>
  ({ ...base, source: "Inspector", os: "", scanned: false, error, counts: zero(), total: 0, packages: [] });

/** Reads one image's Inspector answer. Only ACTIVE findings count (a suppressed or closed finding is not an open one). */
/** Inspector keeps ADDING findings after the registry says the scan is complete (seen: 58, then 397, with the same completion time). A read of an image that finished
 * less than this long ago is not counted: a partial list would look like a smaller (or empty) list, and "better" or "clean" would be judged on it. */
export const SETTLE_MS = 60 * 60_000;

export function readInspector(report: InspectorImageReport | null | undefined, tag: string, digest: string, pushed: string, now: Date = new Date(), second?: InspectorSecondRead): ImageScan {
  const base = { tag, digest: digest.replace(/^sha256:/, "").slice(0, 12), pushed };
  if (!report || typeof report !== "object") return failed(base, "The scan did not give an answer that could be read.");
  const status = report.imageScanStatus?.status;
  // Enhanced scanning (Inspector) reports "ACTIVE" for an image it scans and keeps scanning; the basic scanner reports "COMPLETE". Both are an answer.
  if (status !== "COMPLETE" && status !== "ACTIVE") return failed(base, status ? `Inspector has not finished this image (status ${status}).` : "Inspector gave no scan status for this image.");
  const done = Date.parse(report.imageScanFindings?.imageScanCompletedAt ?? "");
  if (Number.isNaN(done)) return failed(base, "Inspector gave no time for when this scan finished: it cannot be told whether the list is complete, so it is not counted.");
  if (now.getTime() - done < SETTLE_MS) return failed(base, `Inspector finished this image ${Math.max(0, Math.round((now.getTime() - done) / 60_000))} minutes ago and may still be adding findings: it is not counted yet, so it is not clean. Read again after an hour.`);
  let list = report.imageScanFindings?.enhancedFindings;
  // No list from the registry: the second read may stand in, but only when Inspector's coverage says THIS digest is actively scanned (an image Inspector never scanned also has no findings).
  if (!Array.isArray(list) && second) {
    const hex = digest.replace(/^sha256:/, "");
    const covered = Array.isArray(second.coverage) && hex.length === 64 && second.coverage.some((c) => scannedOnce(c) && !!c.resourceId?.includes(hex));
    const all = second.findings;
    const placed = Array.isArray(all) && all.every((f) => !!f?.resources?.some((r) => r?.details?.awsEcrContainerImage?.imageHash));
    if (covered && placed) list = all!.filter((f) => f.resources!.some((r) => r?.details?.awsEcrContainerImage?.imageHash?.includes(hex)));
  }
  // No list at all is not an empty list: only an array says "Inspector looked and these are all".
  if (!Array.isArray(list)) return failed(base, "Inspector's answer has no findings list.");
  if (report.nextToken) return failed(base, "Inspector's answer is cut short (more pages exist): it is not counted, so it is not clean.");
  const counts = zero(), byPkg = new Map<string, VulnPackage>(), seen = new Map<string, { sev: Sev; fixed: string }[]>();
  let platform = "";
  for (const f of list) {
    if (f?.status && f.status !== "ACTIVE") continue;
    const pkgs = f?.packageVulnerabilityDetails?.vulnerablePackages;
    // A finding with no vulnerability id could not be compared with a candidate's findings later: it is unread, not counted.
    if (!f || !Array.isArray(pkgs) || pkgs.length === 0 || pkgs.some((p) => !p?.name) || !f.packageVulnerabilityDetails?.vulnerabilityId)
      return failed(base, "A finding of this image could not be read: the image is not counted, so it is not clean.");
    platform ||= f.resources?.[0]?.details?.awsEcrContainerImage?.platform ?? "";
    const s = sevOf(f.severity), cve = f.packageVulnerabilityDetails.vulnerabilityId;
    counts[s]++; // one finding is one vulnerability, however many libraries it names
    for (const p of pkgs) {
      const installed = `${p.epoch ? `${p.epoch}:` : ""}${p.version ?? ""}${p.release ? `-${p.release}` : ""}`;
      // Inspector writes the literal "NotAvailable" when no fix exists: that is no version.
      const fixed = !p.fixedInVersion || /^notavailable$/i.test(p.fixedInVersion.trim()) ? "" : p.fixedInVersion;
      const key = `${p.name}|${installed}`, cur = byPkg.get(key);
      seen.set(key, [...(seen.get(key) ?? []), { sev: s, fixed }]);
      if (!cur) byPkg.set(key, { name: p.name!, installed, fixed, count: 1, worst: s, cves: [cve] });
      else {
        cur.count++;
        cur.worst = worse(cur.worst, s);
        if (!cur.cves!.includes(cve)) cur.cves!.push(cve);
      }
    }
  }
  // The version to reach is tied to the critical and high findings of the library (all findings when it has none): every one of them must name a fix, or no version is offered
  // (a fix for a low finding is never offered as the fix for a critical one).
  for (const [key, row] of byPkg) {
    const all = seen.get(key)!, urgent = all.filter((x) => x.sev === "CRITICAL" || x.sev === "HIGH");
    const rel = urgent.length ? urgent : all;
    row.fixed = rel.every((x) => x.fixed) ? rel.map((x) => x.fixed).reduce((a, b) => stricter(a, b)) : "";
  }
  const packages = [...byPkg.values()].sort((a, b) => ORDER.indexOf(a.worst) - ORDER.indexOf(b.worst) || b.count - a.count || a.name.localeCompare(b.name));
  return { ...base, source: "Inspector", os: osOf(platform), scanned: true, counts, total: ORDER.reduce((n, k) => n + counts[k], 0), packages };
}
