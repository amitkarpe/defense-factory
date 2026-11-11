// Amazon Inspector's own fixed version as a source (Goal 20 phase B step 3, Issue #99, FUTURE row 32).
// An ACTIVE finding is the scanner's live answer and is already used. A CLOSED finding keeps the `fixedInVersion` of the package: after every server is
// patched there is no active finding left, and the notice alone is one source. A closed finding is written by Amazon Inspector, not by the notice,
// so it can be the other source. Pure: no network, no file system. The bridge asks Amazon Inspector (read-only) and gives the rows here.

import { compareVersionRelease, parseEvr } from "./rpm.ts";
import { FEED_OLD_DAYS } from "./alas.ts";

/** One closed finding of one server: the CVE number, when Amazon Inspector last changed it, and the packages with the version that fixes each. */
export interface ClosedFinding { cve: string; updatedAt: string; packages: { name: string; fixed: string }[] }

/** "name|CVE-YYYY-NNNN" -> the fixed version, as a list of ONE: the highest (a first fix can be partial, see ALAS). */
export type ClosedFixed = Record<string, string[]>;

const DAY_MS = 24 * 3600 * 1000;
const FIXED = /^[\d:][\w.:~+-]*$/;
const CVE = /^CVE-\d{4}-\d{4,7}$/i;

/**
 * The fixed versions from closed findings. A finding that Amazon Inspector changed more than 7 days ago, or with a date that cannot be read, is left out:
 * like a stale ALAS cache, an old record can miss the later fix that finishes the job. Several versions for one package and CVE: the highest.
 */
export function closedFixed(rows: ClosedFinding[], today = new Date()): ClosedFixed {
  const best = new Map<string, string>();
  for (const row of rows) {
    const age = today.getTime() - Date.parse(row.updatedAt);
    if (!(age <= FEED_OLD_DAYS * DAY_MS) || !CVE.test(row.cve)) continue;
    for (const { name, fixed } of row.packages) {
      if (!name || !FIXED.test(fixed)) continue;
      const key = `${name}|${row.cve.toUpperCase()}`;
      const had = best.get(key);
      if (had === undefined || compareVersionRelease(parseEvr(fixed), parseEvr(had)) > 0) best.set(key, fixed);
    }
  }
  return Object.fromEntries([...best].map(([key, fixed]) => [key, [fixed]]));
}

/**
 * The fixed versions that closed findings name for a package and a CVE number. A package name from a notice can be the base of an Amazon Linux package
 * ("curl" is "curl-minimal" on Amazon Linux 2023), so that name is tried as well, as for ALAS. Nothing named: an empty list.
 */
export const closedFixedOf = (index: ClosedFixed): ((name: string, cve: string) => string[]) =>
  (name, cve) => index[`${name}|${cve.toUpperCase()}`] ?? index[`${name}-minimal|${cve.toUpperCase()}`] ?? [];
