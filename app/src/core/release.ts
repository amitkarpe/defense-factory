// Version numbers of products that are not Linux packages (Goal 18): GitLab 16.5.3, MongoDB 7.0.4, Docker 25.0.5, lodash 4.17.20.
// A vendor fixes several release lines at once ("16.7.2, 16.6.4 and 16.5.6"). The question for the register is:
// is the version we run at or above the fixed version of its own release line? Pure rules, no network.

/** "16.5.3-ee" or "v7.0.4" as numbers: [16, 5, 3]. Null when it does not start with a number. */
export function releaseOf(version: string): number[] | null {
  const m = /^v?(\d+(?:\.\d+){0,3})/i.exec(version.trim());
  return m ? m[1].split(".").map(Number) : null;
}

export function compareRelease(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const VERSION = /\bv?\d+\.\d+(?:\.\d+){0,2}(?![\d.]*\d)/g;

/**
 * The fixed versions that a notice names, for each release line. `first` is the fixed version that was read for the row.
 * The other ones are taken from the same sentence of the notice only: "released versions 16.7.2, 16.6.4 and 16.5.6".
 * A sentence about the affected versions ("16.1 to 16.7.1") is another sentence, so it is not used.
 */
export function fixedIn(text: string, first: string): string[] {
  const start = releaseOf(first);
  if (!start || first === "0") return [];
  const out = [first.replace(/^v/i, "")];
  // A sentence ends at an empty line, or at a full stop that is followed by a space and a capital letter.
  const sentence = text.split(/\n\s*\n|(?<=[.!?])\s+(?=[A-Z])/).find((s) => new RegExp(`(^|[^\\d.])v?${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\d.]*\\d)`).test(s));
  for (const m of sentence?.match(VERSION) ?? []) {
    const v = m.replace(/^v/i, "");
    // A date (2024.11.05) or an address is not a version: no first number over 999, no number with a leading zero.
    if (/(^|\.)0\d/.test(v) || Number(v.split(".")[0]) > 999) continue;
    if (releaseOf(v)!.length === start.length && !out.includes(v)) out.push(v);
  }
  return out.slice(0, 12);
}

/** 7.0.6-rc1, 2.0.0-beta.2: a release before the final one. The register tells us the number but not the order, so a person checks. */
export const isPrerelease = (version: string): boolean => /[-.\s](alpha|beta|rc|pre|preview|snapshot|dev|nightly|canary)/i.test(version);

export type Verdict =
  | { state: "affected"; fixed: string; why: string }
  | { state: "current"; fixed: string; why: string }
  | { state: "unknown"; why: string };

/**
 * Is the version we run below the fixed version? `fixed` holds one fixed version for each release line the vendor fixed.
 * - Our release line has a fixed version: we are affected when we are below it.
 * - We are above every fixed version: current.
 * - One fixed version only, and we are below it: affected.
 * - We are below every fixed version of several lines: not known. The problem may be newer than our version; a person checks.
 * - We are between two lines, and our line has no fixed version: affected. The way out is a fixed release line.
 */
export function verdictFor(ours: string, fixed: string[]): Verdict {
  const v = rawVerdict(ours, fixed);
  return v.state === "current" && isPrerelease(ours) ? { state: "unknown", why: `${ours} is a prerelease; it can be older than the fixed version ${v.fixed}. A person checks.` } : v;
}

function rawVerdict(ours: string, fixed: string[]): Verdict {
  const mine = releaseOf(ours);
  if (!mine) return { state: "unknown", why: "The register has no version number for it." };
  const lines = fixed.map((f) => ({ text: f, release: releaseOf(f) })).filter((f): f is { text: string; release: number[] } => !!f.release && f.text !== "0")
    .sort((a, b) => compareRelease(a.release, b.release));
  if (!lines.length) return { state: "unknown", why: "The notice names no fixed version." };
  const sameLine = lines.find((f) => f.release.length >= 3 && f.release[0] === mine[0] && f.release[1] === (mine[1] ?? 0));
  if (sameLine) {
    return compareRelease(mine, sameLine.release) < 0
      ? { state: "affected", fixed: sameLine.text, why: `The fixed version of this release line is ${sameLine.text}.` }
      : { state: "current", fixed: sameLine.text, why: `That is at or above ${sameLine.text}, the fixed version of this release line.` };
  }
  const top = lines[lines.length - 1];
  if (compareRelease(mine, top.release) > 0) return { state: "current", fixed: top.text, why: `That is above ${top.text}, the newest fixed version in the notice.` };
  if (lines.length === 1) return { state: "affected", fixed: top.text, why: `The fixed version is ${top.text}.` };
  if (compareRelease(mine, lines[0].release) < 0) return { state: "unknown", why: `That is older than every fixed version in the notice (${lines.map((f) => f.text).join(", ")}). The notice says from which version the problem exists.` };
  const next = lines.find((f) => compareRelease(mine, f.release) < 0)!;
  return { state: "affected", fixed: next.text, why: `This release line has no fixed version in the notice. The next fixed version is ${next.text}.` };
}
