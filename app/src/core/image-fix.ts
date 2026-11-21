// Goal E (Issue #533, milestone 2): ONE proposed fix for one image, and the verdict on its candidate. Pure logic: nothing here builds, pushes or calls AWS.
// The proposal is text from a fixed table (never a command taken from a finding). A candidate always gets a NEW tag; a repository that DF does not own
// is never the place a candidate goes. A candidate is "better" only when it has fewer critical and high findings AND no finding the source image did not have.

import { BASE_TAG, baseOs, newTagOf, type ImageScan } from "./containers.ts";

export type FixKind = "base-bump" | "package-upgrade";

export interface FixProposal {
  /** "none": no fix is proposed, and `reason` says why in plain words. */
  kind: FixKind | "none";
  reason: string;
  /** The source image (repository and tag). Never changed. */
  source: { repo: string; tag: string };
  /** Where the candidate goes: a DF-owned repository and a NEW tag. Empty when kind is "none". */
  candidate: { repo: string; tag: string };
  /** For "package-upgrade": the libraries and the version to reach (at most 5, worst first). */
  packages: { name: string; to: string }[];
}

const critHigh = (s: ImageScan): number => s.counts.CRITICAL + s.counts.HIGH;
const none = (source: FixProposal["source"], reason: string): FixProposal => ({ kind: "none", reason, source, candidate: { repo: "", tag: "" }, packages: [] });

/**
 * The one fix for one image. The table, in order:
 *  1. not scanned: none (never a proposal from a scan that did not give an answer);
 *  2. no critical or high finding: none;
 *  3. the image is not on the newest Amazon Linux base (and is not itself a rebuild): "base-bump", the same fixed rebuild as Goal 12;
 *  4. a critical or high finding names a fixed version: "package-upgrade" of those libraries;
 *  5. otherwise none ("no fixed version is known").
 * `sourceOwned` is true only for a repository this project made (the lab's own). A candidate for a repository DF does not own goes to `candidateRepo`,
 * and `candidateRepo` must then be another repository.
 */
export function proposeFix(scan: ImageScan, sourceRepo: string, sourceOwned: boolean, candidateRepo: string, newestBase: string | undefined): FixProposal {
  const source = { repo: sourceRepo, tag: scan.tag };
  if (!scan.scanned) return none(source, "This image could not be scanned, so no fix is proposed. That is not an all-clear.");
  if (critHigh(scan) === 0) return none(source, "No critical or high finding: nothing to fix first.");
  if (!sourceOwned && candidateRepo === sourceRepo) return none(source, "A candidate would go into a repository that DF does not own: refused.");
  if (!candidateRepo) return none(source, "No DF-owned repository is named for the candidate.");
  const onBase = !!newestBase && BASE_TAG.test(newestBase);
  // Inspector names only the major release ("Amazon Linux 2023"), never the exact base: a base bump cannot be judged from it, so none is proposed.
  if (onBase && scan.source !== "Inspector" && scan.os !== baseOs(newestBase!) && !scan.tag.includes("-on-")) {
    const tag = newTagOf(scan.tag, newestBase!);
    if (tag.length <= 128) return { kind: "base-bump", reason: `Rebuild on the newest Amazon Linux base (${newestBase}).`, source, candidate: { repo: candidateRepo, tag }, packages: [] };
  }
  const fixable = scan.packages.filter((p) => p.fixed && (p.worst === "CRITICAL" || p.worst === "HIGH")).slice(0, 5);
  if (fixable.length) {
    const tag = `${scan.tag}-fix-${scan.digest.slice(0, 8)}`;
    if (tag.length > 128) return none(source, "The new tag would be too long: no proposal.");
    return { kind: "package-upgrade", reason: `Upgrade ${fixable.length === 1 ? "one library" : `${fixable.length} libraries`} to the version that fixes them.`, source, candidate: { repo: candidateRepo, tag }, packages: fixable.map((p) => ({ name: p.name, to: p.fixed })) };
  }
  return none(source, "No fixed version is known for the critical and high findings.");
}

export interface CandidateVerdict {
  verdict: "better" | "not-better" | "unread";
  text: string;
  before: { criticalHigh: number };
  after: { criticalHigh: number } | null;
  /** CVE numbers the candidate has and the source image did not. */
  newFindings: string[];
}

const cvesOf = (s: ImageScan): Set<string> => new Set(s.packages.flatMap((p) => p.cves ?? []));

/** Before and after. "better" needs fewer critical and high findings AND no new finding. A candidate that could not be read is "unread", never "better". */
export function judgeCandidate(before: ImageScan, after: ImageScan): CandidateVerdict {
  const b = { criticalHigh: critHigh(before) };
  if (!before.scanned) return { verdict: "unread", text: "The source image was not read: no before and after.", before: b, after: null, newFindings: [] };
  if (!after.scanned) return { verdict: "unread", text: "The candidate could not be scanned: not proven. Check again.", before: b, after: null, newFindings: [] };
  const a = { criticalHigh: critHigh(after) };
  const was = cvesOf(before), newFindings = [...cvesOf(after)].filter((c) => !was.has(c)).sort();
  if (newFindings.length) return { verdict: "not-better", text: `Not better: the candidate has ${newFindings.length} finding${newFindings.length === 1 ? "" : "s"} that the source image did not have (${newFindings.slice(0, 5).join(", ")}).`, before: b, after: a, newFindings };
  if (a.criticalHigh >= b.criticalHigh) return { verdict: "not-better", text: `Not better: critical and high findings went from ${b.criticalHigh} to ${a.criticalHigh}.`, before: b, after: a, newFindings };
  return { verdict: "better", text: `Better: critical and high findings went from ${b.criticalHigh} to ${a.criticalHigh}, and there is no new finding.`, before: b, after: a, newFindings };
}

/** Goal E (#533): before and after for every candidate image in a read. A candidate's tag is `<source tag>-on-<base>` (see `newTagOf`); its source is the scan with the tag before `-on-`. Both must be in the same read. */
export function candidatesOf(scans: ImageScan[]): { candidate: string; source: string; verdict: CandidateVerdict["verdict"]; text: string }[] {
  const out: { candidate: string; source: string; verdict: CandidateVerdict["verdict"]; text: string }[] = [];
  for (const after of scans) {
    const at = after.tag.lastIndexOf("-on-");
    if (at <= 0) continue;
    const source = scans.find((s) => s.tag === after.tag.slice(0, at));
    if (!source) continue;
    const j = judgeCandidate(source, after);
    out.push({ candidate: after.tag, source: source.tag, verdict: j.verdict, text: j.text });
  }
  return out;
}
