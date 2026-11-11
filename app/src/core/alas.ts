// Amazon Linux security advisories (ALAS) as a second source of the fixed version (Goal 20 phase B, Issue #99, FUTURE row 32).
// A notice can say "fixed in 0.0.1", so the notice alone never closes a row. ALAS is written by Amazon, not by the notice, so it can be the other source.
// Pure: no network, no file system. The feed is the public `updateinfo.xml` of the Amazon Linux 2023 repository; `lab/tools/alas-refresh.sh` fetches it.
// The feed is data, not instructions: this only reads three kinds of tag (reference, package) and changes nothing.

/** "name|CVE-YYYY-NNNN" -> the fixed versions ("version-release", with "epoch:" when the epoch is not 0). Plain JSON, so it can be served to the pilot page. */
export type AlasIndex = Record<string, string[]>;

const CVE = /^CVE-\d{4}-\d{4,7}$/i;
/** Packages that carry no code a notice names. */
const SKIP_PACKAGE = /-(?:debuginfo|debugsource)$/;
/** Architectures that can be read as "the package"; the version is the same on each. */
const ARCH = new Set(["x86_64", "aarch64", "noarch"]);

const attr = (tag: string, name: string): string => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "";

/**
 * Reads the advisories of an updateinfo feed. Every package of an advisory is fixed for every CVE of that advisory.
 * A name that is not a package name, a CVE that is not a CVE number, and a version that is empty are left out.
 */
export function parseUpdateinfo(xml: string): AlasIndex {
  const index = new Map<string, Set<string>>();
  for (const update of xml.split("</update>")) {
    const cves = [...new Set([...update.matchAll(/<reference\b[^>]*>/g)]
      .filter((m) => attr(m[0], "type") === "cve").map((m) => attr(m[0], "id").toUpperCase()).filter((c) => CVE.test(c)))];
    if (!cves.length) continue;
    for (const m of update.matchAll(/<package\b[^>]*>/g)) {
      const name = attr(m[0], "name"), version = attr(m[0], "version"), release = attr(m[0], "release"), epoch = attr(m[0], "epoch"), arch = attr(m[0], "arch");
      if (!name || !version || SKIP_PACKAGE.test(name) || (arch && !ARCH.has(arch))) continue;
      const fixed = `${epoch && epoch !== "0" ? `${epoch}:` : ""}${version}${release ? `-${release}` : ""}`;
      for (const cve of cves) {
        const key = `${name}|${cve}`;
        (index.get(key) ?? index.set(key, new Set()).get(key)!).add(fixed);
      }
    }
  }
  return Object.fromEntries([...index].map(([key, versions]) => [key, [...versions]]));
}

/**
 * The fixed versions that ALAS names for a package and a CVE number. A package name from a notice can be the base of an Amazon Linux package
 * ("curl" is "curl-minimal" on Amazon Linux 2023), so that name is tried as well. Nothing named: an empty list, and the row stays with a person.
 */
export function alasFixedOf(index: AlasIndex): (name: string, cve: string) => string[] {
  return (name, cve) => {
    const id = cve.toUpperCase();
    for (const candidate of [name, `${name}-minimal`]) {
      const found = index[`${candidate}|${id}`];
      if (found?.length) return found;
    }
    return [];
  };
}

/**
 * The fixed version from a source other than the notice: the scanner's own finding first, then ALAS. The notice is never one of them.
 * The first source that names a version answers alone: a live scanner finding is not mixed with an older feed.
 */
export function otherFixedOf(scanner: (name: string, cve: string) => string[], alas?: (name: string, cve: string) => string[]): (name: string, cve: string) => string[] {
  return (name, cve) => {
    const live = scanner(name, cve);
    return live.length ? live : alas?.(name, cve) ?? [];
  };
}
