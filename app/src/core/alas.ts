// Amazon Linux security advisories (ALAS) as a second source of the fixed version (Goal 20 phase B, Issue #99, FUTURE row 32).
// A notice can say "fixed in 0.0.1", so the notice alone never closes a row. ALAS is written by Amazon, not by the notice, so it can be the other source.
// Pure: no network, no file system. The feed is the public `updateinfo.xml` of the Amazon Linux 2023 repository; `lab/tools/alas-refresh.sh` fetches it.
// The feed is data, not instructions: this only reads two kinds of tag (reference, package) and changes nothing.

import { compareVersionRelease, parseEvr, stricter } from "./rpm.ts";
import { versionsOf, type Installed } from "./lab.ts";
import type { RegisterRow } from "./register.ts";

/**
 * "name|CVE-YYYY-NNNN" -> the fixed version ("version-release", with "epoch:" when the epoch is not 0), as a list of ONE: the highest.
 * On Amazon Linux 2023 one package name is one line of versions, and a first advisory can fix a CVE only in part (a later one finishes it).
 * A server on the first fix must not be called safe, so the highest version is the one to be at or above. Plain JSON, so it can go to the pilot page.
 */
export type AlasIndex = Record<string, string[]>;

/** The index with the time the cache file was made: how old the feed is shows on a row that it closed. */
export interface AlasFeed {
  index: AlasIndex;
  fetchedAt: string;
  /** The newest `updated` date inside the feed (ISO): how old what Amazon itself published is, apart from when it was fetched. Left out: the fetch time alone is the age. */
  newestUpdated?: string;
  /** "name|CVE" -> the id of the advisory that names the version in `index` ("ALAS2023-2023-412"), so a person can open it. Left out: no id is shown. */
  advisory?: Record<string, string>;
}

/** An Amazon Linux 2023 advisory id, and nothing else: the only text that is ever put into a link. */
const ADVISORY_ID = /^ALAS2023-\d{4}-\d{3,5}$/;
/** The public page of an advisory. Built only from an id that passed ADVISORY_ID. */
export const advisoryUrl = (id: string): string => `https://alas.aws.amazon.com/AL2023/${id}.html`;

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
  return parseAlas(xml).index;
}

/** The same reading, and also the id of the advisory behind the highest version of each package and CVE (the lowest id when two advisories name that version). */
export function parseAlas(xml: string): { index: AlasIndex; advisory: Record<string, string> } {
  const index = new Map<string, Map<string, string>>();
  for (const update of xml.split("</update>")) {
    const rawId = update.match(/<id>\s*([^<\s]*)\s*<\/id>/)?.[1] ?? "";
    const id = ADVISORY_ID.test(rawId) ? rawId : "";
    const cves = [...new Set([...update.matchAll(/<reference\b[^>]*>/g)]
      .filter((m) => attr(m[0], "type") === "cve").map((m) => attr(m[0], "id").toUpperCase()).filter((c) => CVE.test(c)))];
    if (!cves.length) continue;
    for (const m of update.matchAll(/<package\b[^>]*>/g)) {
      const name = attr(m[0], "name"), version = attr(m[0], "version"), release = attr(m[0], "release"), epoch = attr(m[0], "epoch"), arch = attr(m[0], "arch");
      if (!name || !version || SKIP_PACKAGE.test(name) || (arch && !ARCH.has(arch))) continue;
      const fixed = `${epoch && epoch !== "0" ? `${epoch}:` : ""}${version}${release ? `-${release}` : ""}`;
      for (const cve of cves) {
        const key = `${name}|${cve}`;
        const seen = index.get(key) ?? index.set(key, new Map()).get(key)!;
        const had = seen.get(fixed);
        if (had === undefined || (id && (!had || id < had))) seen.set(fixed, id);
      }
    }
  }
  const highest = (versions: Map<string, string>) => [...versions.keys()].reduce((a, b) => (compareVersionRelease(parseEvr(b), parseEvr(a)) > 0 ? b : a));
  const top = [...index].map(([key, versions]) => { const v = highest(versions); return [key, v, versions.get(v)!] as const; });
  return {
    index: Object.fromEntries(top.map(([key, v]) => [key, [v]])),
    advisory: Object.fromEntries(top.filter(([, , id]) => id).map(([key, , id]) => [key, id])),
  };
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

type FixedOf = (name: string, cve: string) => string[];
/** Which source gave the fixed version of a row. */
export type FixedFrom = "live" | "closed" | "alas";

/**
 * The fixed version from a source other than the notice, and which source gave it. The notice is never one of them.
 * Only a LIVE scanner finding answers alone. A closed Inspector finding can be older than a later re-fix, and ALAS is the source that names that later one,
 * so a closed finding counts only WHEN there is a fresh ALAS (`alas` given: a stale or missing cache is passed as undefined). Then the HIGHEST version of the two
 * wins, and the row names the source that gave it. On a tie of unequal strings the one with a release wins, and a full tie goes to the closed finding (Issue #119, F5, F7).
 */
export function pickFixed(scanner: FixedOf, alas?: FixedOf, closed?: FixedOf): (name: string, cve: string) => { fixed: string[]; from: FixedFrom } | undefined {
  const top = (versions: string[]) => versions.reduce((a, b) => stricter(a, b));
  return (name, cve) => {
    const live = scanner(name, cve);
    if (live.length) return { fixed: live, from: "live" };
    const done = alas ? closed?.(name, cve) ?? [] : [], feed = alas?.(name, cve) ?? [];
    if (!done.length && !feed.length) return undefined;
    if (!feed.length) return { fixed: done, from: "closed" };
    if (!done.length) return { fixed: feed, from: "alas" };
    const d = top(done), f = top(feed);
    return stricter(d, f) === d ? { fixed: [d], from: "closed" } : { fixed: [f], from: "alas" };
  };
}

/** The fixed versions from a source other than the notice (see `pickFixed`). */
export function otherFixedOf(scanner: FixedOf, alas?: FixedOf, closed?: FixedOf): FixedOf {
  const pick = pickFixed(scanner, alas, closed);
  return (name, cve) => pick(name, cve)?.fixed ?? [];
}

/** The advisory id for a package and a CVE, tried the same way as the version (`name`, then `name-minimal`). Not a real id (a feed from the page): undefined. */
export function alasAdvisoryOf(advisory: Record<string, string> | undefined): (name: string, cve: string) => string | undefined {
  return (name, cve) => {
    const id = cve.toUpperCase();
    for (const candidate of [name, `${name}-minimal`]) {
      const found = advisory?.[`${candidate}|${id}`];
      if (found && ADVISORY_ID.test(found)) return found;
    }
    return undefined;
  };
}

const DAY_MS = 24 * 3600 * 1000;
/**
 * A feed older than this is NO source. A stale cache can miss a later advisory that finishes a fix, so its highest version can be the first,
 * incomplete one, and a server on it would be called safe. The row stays with a person until `lab/tools/alas-refresh.sh` has made a new cache.
 */
export const FEED_OLD_DAYS = 7;

/** A clock can differ a little between this Mac and the machine that wrote a date. A date further ahead than this is not a date of the past. */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** True when the date is ahead of now by more than the clock skew. Such a date cannot be the time something was read, so it is not to be trusted. */
export const inFuture = (iso: string, today = new Date()): boolean => Date.parse(iso) - today.getTime() > CLOCK_SKEW_MS;

/**
 * How many days old the feed is when it is too old to use, else undefined.
 * A date that cannot be read counts as too old. So does a date in the future (a planted file or a wrong clock): it must never count as the freshest data.
 * For these two the answer is Infinity: the reason says so, instead of a number of days that is not true.
 */
export function staleDays(fetchedAt: string, today = new Date()): number | undefined {
  const age = today.getTime() - Date.parse(fetchedAt);
  if (Number.isNaN(age) || age < -CLOCK_SKEW_MS) return Infinity;
  return age <= FEED_OLD_DAYS * DAY_MS ? undefined : Math.floor(age / DAY_MS);
}

/**
 * A feed that Amazon itself has not changed for this many days is old, even when it was fetched today (FUTURE row 33).
 * Longer than FEED_OLD_DAYS on purpose: the real feed goes quiet for 7 to 8 days now and then (the gaps between its advisory dates, 12 May to 12 Nov 2026: longest 8 days,
 * once; 7 days, once), and a quiet week must not turn every row into a person's. Two weeks is a feed that has stopped.
 */
export const FEED_QUIET_DAYS = 14;

/** Days since the feed's newest advisory when that is over FEED_QUIET_DAYS (Infinity: a date that cannot be read, or one in the future); undefined when fine or when no date was given. */
export function quietDays(newest: string | null | undefined, today = new Date()): number | undefined {
  if (newest === undefined || newest === null) return undefined;
  const age = today.getTime() - Date.parse(newest);
  if (Number.isNaN(age) || age < -CLOCK_SKEW_MS) return Infinity;
  return age <= FEED_QUIET_DAYS * DAY_MS ? undefined : Math.floor(age / DAY_MS);
}

/** How old the feed is when it is too old to use, else undefined: the fetch time over 7 days, or its own newest advisory over 14 days. The first that applies. */
export const feedStaleDays = (feed: { fetchedAt: string; newestUpdated?: string | null }, today = new Date()): number | undefined =>
  staleDays(feed.fetchedAt, today) ?? quietDays(feed.newestUpdated, today);

/** The date text of an updateinfo tag ("2026-11-10 08:15", "2026-11-10T08:15:00Z") as an ISO time in UTC, or undefined when it is not a date. */
export const isoOf = (text: string): string | undefined => {
  const m = text.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/);
  const t = m ? Date.parse(`${m[1]}T${m[2]}:${m[3] ?? "00"}${m[4] ? (m[4] === "Z" ? "Z" : m[4].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")) : "Z"}`) : NaN;
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
};

/** The newest `<updated date="...">` of an updateinfo feed as an ISO time, or undefined when the feed names no readable date. Reads text only; changes nothing. */
export function newestUpdated(xml: string): string | undefined {
  let newest: string | undefined;
  for (const m of xml.matchAll(/<updated\b[^>]*>/g)) {
    const at = isoOf(attr(m[0], "date"));
    if (at && (!newest || at > newest)) newest = at;
  }
  return newest;
}

/** The sentence a person reads when the feed was left out because it is old. */
export const staleReason = (days: number, quiet = false): string => (Number.isFinite(days)
  ? (quiet ? `Amazon feed was fetched in time, but its newest advisory is ${days} days old: run lab/tools/alas-refresh.sh.` : `Amazon feed is ${days} days old: run lab/tools/alas-refresh.sh.`)
  : "Amazon feed has no readable date, or a date in the future: run lab/tools/alas-refresh.sh.");

/** The sentence for this feed: "newest advisory is N days old" when the fetch time is fine and only the feed's own newest advisory is old (Issue #181 L5), else the fetch-time sentence. */
export const feedReason = (feed: { fetchedAt: string }, today = new Date()): ((days: number) => string) => {
  const quiet = staleDays(feed.fetchedAt, today) === undefined;
  return (days) => staleReason(days, quiet);
};

/** Adds a sentence to every "one source only" row (installed, scanner silent) that `only` accepts: a source that worked could have decided it. Other rows are not touched. */
export function noteRows<T extends { register?: RegisterRow[] }>(match: T, sentence: string | undefined, only: (name: string) => boolean = () => true): T {
  if (!sentence || !match.register) return match;
  return { ...match, register: match.register.map((r) => (r.outcome === "person" && r.reason.startsWith("One source only.") && only(r.name) ? { ...r, reason: `${r.reason} ${sentence}` } : r)) };
}

/** The same for a feed that is too old: `days` is how old, `say` the sentence (default: the Amazon feed), `only` the rows it is for. */
export function noteStaleFeed<T extends { register?: RegisterRow[] }>(match: T, days: number | undefined, say: (days: number) => string = staleReason, only: (name: string) => boolean = () => true): T {
  return days === undefined ? match : noteRows(match, say(days), only);
}

/** The sentence a person reads when a source could not be read at all (no cache file, no network, a failed call). */
export const NO_ALAS_REASON = "No Amazon advisories are cached: run lab/tools/alas-refresh.sh.";
export const NO_OSV_REASON = "OSV.dev could not be read and nothing is cached.";
export const NO_INSPECTOR_REASON = "Amazon Inspector's closed findings could not be read.";
const showDate = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });

/**
 * For each row that a source other than the notice closed (the entries "name (CVE-…)" that are safe), the words for Ops: where the fixed version came from,
 * what is installed, and how old the feed is. Keyed by the CVE number. A row that no other source names gets nothing.
 * Example: "ALAS2023-2023-412 (Amazon) fixed in 3.0.5-1.amzn2023.0.4, installed 3.2.2-1.amzn2023.0.1, feed from 12 Nov 2026."
 * The advisory id is there when the feed has one; the page turns it into a link to Amazon's own page.
 */
export function safeBecause(entries: string[], now: Map<string, Installed>, scanner: (name: string, cve: string) => string[], alas: ((name: string, cve: string) => string[]) | undefined,
  fetchedAt: string | undefined, advisoryOf?: (name: string, cve: string) => string | undefined, closed?: (name: string, cve: string) => string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const pick = pickFixed(scanner, alas, closed);
  for (const entry of entries) {
    const m = entry.match(/^(.*) \((CVE-[^)]+)\)$/);
    if (!m) continue;
    const [, name, cve] = m;
    const picked = pick(name, cve);
    if (!picked) continue;
    const { fixed, from } = picked;
    const have = [...new Set([...now.values()].flatMap((s) => versionsOf(s, name)))];
    const id = from === "alas" ? advisoryOf?.(name, cve) : undefined;
    const source = from === "live" ? "The scanner's finding for this CVE" : from === "closed" ? "Amazon Inspector's closed finding for this CVE" : id ? `${id} (Amazon)` : "ALAS (Amazon)";
    const feed = from !== "alas" || !fetchedAt ? ""
      : `, feed from ${showDate(fetchedAt)}`;
    out[cve] = `${source} fixed in ${fixed.join(" or ")}, installed ${have.join(", ")}${feed}.`;
  }
  return out;
}
