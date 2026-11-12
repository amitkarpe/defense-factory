// The four answers on a pilot inventory (docs/discovery/pilot-plan.md, option A). Pure: no network, no file system.
// The inventory is the one source for "what is installed" and for "what the register says". It is a table that a person brought,
// so every answer names where it came from, and a row that nothing in the inventory can answer goes to a person.

import { NO_ALAS_REASON, NO_OSV_REASON, alasAdvisoryOf, alasFixedOf, noteRows, noteStaleFeed, otherFixedOf, safeBecause, staleDays, feedStaleDays, feedReason, type AlasFeed } from "./alas.ts";
import type { AdvisoryItem } from "./advisory.ts";
import type { Inventory } from "./inventory.ts";
import { versionsOf, type Installed } from "./lab.ts";
import { compareVersions, groupCovers, personCovers, type MatchResult } from "./match.ts";
import { answerInstalled, answerSilent, readBackAgrees } from "./notice.ts";
import { ecosystemsOf, osvBecause, osvPick, osvStaleReason, type OsvFeed } from "./osv.ts";
import { splitEntry, type RegisterRow } from "./register.ts";

/** The same test as the lab's: a name like "microsoft-windows-tcp/ip" cannot be a package on a server. */
const PACKAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/;

/** What each inventory server has installed, as the lab's check command would answer it. */
export function installedFrom(inv: Pick<Inventory, "servers">): Map<string, Installed> {
  const now = new Map<string, Installed>();
  for (const s of inv.servers) {
    const packages = new Map<string, string[]>();
    for (const p of s.packages) { const k = p.name.toLowerCase(); packages.set(k, [...(packages.get(k) ?? []), p.version]); }
    now.set(s.name, { kernel: "", packages });
  }
  return now;
}

/**
 * Gives every row that no fix group and no person item holds an answer from the inventory:
 * hosted or ours-to-patch (the register), installed and already safe, not ours, or a person.
 * With no register in the inventory nothing is called "hosted" or "not ours": a row that no server has goes to a person.
 */
export function pilotMatch(items: AdvisoryItem[], match: MatchResult, inv: Pick<Inventory, "servers" | "register">, feed?: AlasFeed, today = new Date(), osv?: OsvFeed): MatchResult {
  // A row is held when a fix group or a person item has its PACKAGE and its CVE number. One CVE number can name two packages: the second must get its own answer,
  // not vanish into the line of the first (Issue #119, F2). Handled-before rows exist only in the lab, where the scanner names the packages: by CVE number.
  const handled = new Set((match.handled ?? []).flatMap((h) => h.cves));
  const held = (i: AdvisoryItem) => match.groups.some((g) => groupCovers(g, i)) || match.needsPerson.some((p) => personCovers(p, i)) || handled.has(i.cve);
  const entries = [...new Set(items.filter((i) => !held(i)).map((i) => `${i.pkg} (${i.cve})`))];
  const now = installedFrom(inv);
  const fixedOf = (name: string, cve: string) => items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  const names = inv.servers.map((s) => s.name);
  // The inventory gives the installed versions, but an inventory has no scanner and no fixed version of its own. The notice is never the second source (Issue #99).
  // ALAS (Amazon's own advisories) is one, and only when every server of the inventory says it runs Amazon Linux 2023: its versions mean nothing on another system.
  // Without it nothing that the scanner would be silent about is called safe: a person checks.
  const al2023 = inv.servers.length > 0 && inv.servers.every((s) => /amazon\s+linux\s+2023|\bal2023\b/i.test(s.os));
  // A feed older than 7 days is no source: the cache may miss the advisory that finishes a fix. The rows say so.
  const stale = feed && al2023 ? feedStaleDays(feed, today) : undefined;
  const alas = feed && al2023 && stale === undefined ? alasFixedOf(feed.index) : undefined;
  // OSV.dev is the other source for parts that are installed through npm, pip or maven (the inventory's `via`), and only for those: an operating-system
  // package is read from ALAS. A GitHub-advisory notice (it names an ecosystem or a GHSA id) and the GHSA record in OSV are one source, so that record is left out.
  const ecosystems = ecosystemsOf(inv.servers.map((s) => s.packages));
  const osvStale = osv ? staleDays(osv.fetchedAt, today) : undefined;
  // "A GitHub-advisory notice" is told by what the notice says, not by its file type: an ecosystem, or a GHSA id anywhere in the file (a retyped CSV has no ecosystem column).
  const ghsaNotice = (cve: string) => items.some((i) => i.cve.toUpperCase() === cve && (i.ecosystem || i.ghsa?.length));
  // A record whose id the notice names is the notice too (FUTURE row 34): only a different record can confirm it.
  const namedBy = (cve: string) => items.filter((i) => i.cve.toUpperCase() === cve).flatMap((i) => i.named ?? []);
  const fromOsv = osv && osvStale === undefined ? osvPick(osv.index, ecosystems, ghsaNotice, namedBy) : undefined;
  const parts = (name: string) => ecosystems.has(name.toLowerCase());
  const base = otherFixedOf(() => [], alas);
  const otherFixed = (name: string, cve: string) => (parts(name) ? fromOsv?.(name, cve)?.fixed ?? [] : base(name, cve));
  const agrees = readBackAgrees(now, otherFixed, (have, fixed) => { const c = compareVersions(have, fixed); return c !== null && c >= 0; });
  /** A safe row says which source closed it, what is installed and how old the feed is. */
  const because = <T extends MatchResult>(m0: T): T => {
    // A source that is old says how old; a source that could not be read at all says that. Either way a person checks, and the row says why.
    const noAlas = al2023 && !feed ? NO_ALAS_REASON : undefined, noOsv = !osv ? NO_OSV_REASON : undefined;
    const m = noteRows(noteRows(noteStaleFeed(noteStaleFeed(m0, stale, feed ? feedReason(feed, today) : undefined, (n) => !parts(n)), osvStale, osvStaleReason, parts), noAlas, (n) => !parts(n)), noOsv, parts);
    if (!m.safe?.length) return m;
    const mine = m.safe.filter((e) => parts(splitEntry(e).name)), rest = m.safe.filter((e) => !parts(splitEntry(e).name));
    const own = osv && fromOsv ? osvBecause(mine, (n) => [...now.values()].flatMap((s) => versionsOf(s, n)), fromOsv, osv.fetchedAt) : {};
    return { ...m, safeBecause: { ...safeBecause(rest, now, () => [], alas, feed?.fetchedAt, alasAdvisoryOf(feed?.advisory)), ...own } };
  };
  if (inv.register) {
    return because({ ...match, notHere: [], ...answerSilent(entries, inv.register, names, now, (n) => PACKAGE_NAME.test(n), fixedOf, agrees) });
  }
  const inst = answerInstalled(entries, names, now, (n) => PACKAGE_NAME.test(n), fixedOf, agrees);
  const byName = new Map<string, RegisterRow>();
  for (const e of inst.left) {
    const { name, cve } = splitEntry(e);
    const row = byName.get(name.toLowerCase());
    if (row) { if (cve && !row.cves.includes(cve)) row.cves.push(cve); }
    else byName.set(name.toLowerCase(), { outcome: "person", name, names: [name], cves: cve ? [cve] : [],
      reason: "No server in the inventory has it, and the inventory has no product register. A person decides if it is hosted or not ours." });
  }
  return because({ ...match, notHere: [], safe: inst.safe, unchecked: inst.unchecked, register: [...inst.register, ...byName.values()], current: [] });
}
