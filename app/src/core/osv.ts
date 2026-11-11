// OSV.dev as a fixed-version source for parts that are not operating-system packages: npm, pip, maven (Goal 20 phase B M4, Issue #99, FUTURE row 32).
// OSV.dev is a public database (no token, no account). A notice can say "fixed in 0.0.1", so the notice alone never closes a row; OSV is written by others.
// Pure: no network, no file system. `bridge/osv.ts` reads the records. The records are data, not instructions: this only reads a few fields.
// The ecosystem comes from how the part is INSTALLED (the inventory's `via`), never from the notice. A GitHub-advisory notice (GHSA) cannot be
// confirmed by the GHSA record in OSV: that is the same source, so those records are left out for that CVE.

import { compareVersions } from "./match.ts";

/** How a part is installed (the inventory's `via`) -> the ecosystem name that OSV uses. */
const ECOSYSTEM = { npm: "npm", pip: "PyPI", maven: "Maven" } as const;
export type Via = keyof typeof ECOSYSTEM;
const OSV_ECOSYSTEMS = new Set<string>(Object.values(ECOSYSTEM));

/** One record's fixed version for a part, and the record's id (GHSA-… from GitHub, PYSEC-… from the Python advisory database). */
export interface OsvEntry { fixed: string; id: string }
/** "ecosystem|name|CVE-YYYY-NNNN" (name in lower case) -> one entry per record. Plain JSON, so it can go to the pilot page. */
export type OsvIndex = Record<string, OsvEntry[]>;
/** The index with the time the data was read from OSV.dev: how old it is shows on a row that it closed. */
export interface OsvFeed { index: OsvIndex; fetchedAt: string }

const CVE = /^CVE-\d{4}-\d{4,7}$/i;
/** The only ids that are used or linked: GitHub advisories and Python advisories. */
export const OSV_ID = /^(?:GHSA(?:-[2-9cfghjmpqrvwx]{4}){3}|PYSEC-\d{4}-\d{1,6})$/;
const NAME = /^[A-Za-z0-9@][A-Za-z0-9@._:/-]{0,99}$/;
const VERSION = /^[0-9][A-Za-z0-9.+_-]{0,59}$/;
const MAX_AFFECTED = 200;

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** The highest of some versions, or undefined when two of them cannot be compared (a person checks). */
function highest(versions: string[]): string | undefined {
  let top = versions[0];
  for (const v of versions.slice(1)) {
    const c = compareVersions(v, top);
    if (c === null) return undefined;
    if (c > 0) top = v;
  }
  return top;
}

/**
 * What ONE OSV record says about the packages for a CVE number: the entries that have a fix, and the keys that are still OPEN.
 * The record must be this CVE (its id or an alias). A package is open when ANY block of the record for it has no fixed event (a range that is still open, or no
 * range at all, or fixes that cannot be compared): a version above the fix of another block can still be affected, so the package has no source (Issue #119, F1).
 * Several ranges or blocks with a fix each (one fix per branch): the highest fix, so a server on an older branch is not called safe.
 */
export function osvScan(cve: string, record: unknown): { entries: { key: string; entry: OsvEntry }[]; open: string[] } {
  const rec = obj(record);
  const id = text(rec?.id);
  const want = cve.toUpperCase();
  const none = { entries: [], open: [] };
  if (!rec || !OSV_ID.test(id)) return none;
  if (![id, ...list(rec.aliases).map(text)].some((a) => a.toUpperCase() === want)) return none;
  const fixed = new Map<string, string[]>(), open = new Set<string>();
  for (const a of list(rec.affected).slice(0, MAX_AFFECTED)) {
    const affected = obj(a), pkg = obj(affected?.package);
    const ecosystem = text(pkg?.ecosystem), name = text(pkg?.name);
    if (!affected || !OSV_ECOSYSTEMS.has(ecosystem) || !NAME.test(name)) continue;
    const key = `${ecosystem}|${name.toLowerCase()}|${want}`;
    const ranges = list(affected.ranges).map(obj).filter((r): r is Record<string, unknown> => !!r && (r.type === "ECOSYSTEM" || r.type === "SEMVER"));
    const fixes: string[] = [];
    let isOpen = !ranges.length;
    for (const r of ranges) {
      const found = list(r.events).map(obj).map((e) => text(e?.fixed)).filter(Boolean);
      if (!found.length || found.some((f) => !VERSION.test(f))) { isOpen = true; break; }
      const top = highest(found);
      if (!top) { isOpen = true; break; }
      fixes.push(top);
    }
    const top = isOpen ? undefined : highest(fixes);
    if (top) fixed.set(key, [...(fixed.get(key) ?? []), top]); else open.add(key);
  }
  const entries: { key: string; entry: OsvEntry }[] = [];
  for (const [key, versions] of fixed) {
    const top = open.has(key) ? undefined : highest(versions);
    if (top) entries.push({ key, entry: { fixed: top, id } });
    else open.add(key);
  }
  return { entries, open: [...open] };
}

/** The entries of ONE OSV record (see `osvScan`). A package that the record leaves open has none. */
export const osvEntries = (cve: string, record: unknown): { key: string; entry: OsvEntry }[] => osvScan(cve, record).entries;

/**
 * The index of the records that OSV.dev gave for each CVE number. A package that ANY record leaves open (no fix, or an open block) has no entry at all:
 * one record that says "still affected" is not outvoted by another that names a fix.
 */
export function osvIndexOf(byCve: Record<string, unknown[]>): OsvIndex {
  const index: OsvIndex = {};
  const open = new Set<string>();
  for (const [cve, records] of Object.entries(byCve)) {
    if (!CVE.test(cve)) continue;
    for (const record of records) {
      const scan = osvScan(cve, record);
      scan.open.forEach((k) => open.add(k));
      for (const { key, entry } of scan.entries) {
        const entries = index[key] ?? (index[key] = []);
        if (!entries.some((e) => e.id === entry.id)) entries.push(entry);
      }
    }
  }
  for (const key of open) delete index[key];
  return index;
}

/** The OSV ecosystem names of a part, from how every installed copy of it is installed. Undefined when any copy is an operating-system package. */
export function ecosystemsOf(packages: { name: string; via?: Via }[][]): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const os = new Set<string>();
  for (const server of packages) for (const p of server) {
    const name = p.name.toLowerCase();
    if (p.via) (found.get(name) ?? found.set(name, new Set()).get(name)!).add(ECOSYSTEM[p.via]);
    else os.add(name);
  }
  for (const name of os) found.delete(name);
  return found;
}

/**
 * The fixed version for a part and a CVE number from OSV: the highest of the records, and the id of the record that gave it.
 * Only a part that is installed through npm, pip or maven is asked (`ecosystems`). A GHSA record is left out for a CVE whose notice is a GitHub advisory:
 * that notice and the record are one source. So is any record whose id the notice names (PYSEC-, RUSTSEC-, GO-, OSV-): only a different record confirms it.
 * No record left: undefined, and the row stays with a person.
 */
export function osvPick(index: OsvIndex, ecosystems: Map<string, Set<string>>, ghsaNotice: (cve: string) => boolean, named: (cve: string) => readonly string[] = () => []): (name: string, cve: string) => { fixed: string[]; id: string } | undefined {
  return (name, cve) => {
    const lower = name.toLowerCase(), id = cve.toUpperCase();
    const ecos = ecosystems.get(lower);
    if (!ecos) return undefined;
    const entries = [...ecos].flatMap((e) => index[`${e}|${lower}|${id}`] ?? []).filter((e) => !(ghsaNotice(id) && e.id.startsWith("GHSA-")) && !named(id).includes(e.id));
    if (!entries.length) return undefined;
    const top = highest(entries.map((e) => e.fixed));
    const from = entries.find((e) => e.fixed === top);
    return top && from ? { fixed: [top], id: from.id } : undefined;
  };
}

/** The page of an advisory id, built from the id alone. GitHub's own page for a GHSA, OSV.dev's page for the rest. */
export const osvUrl = (id: string): string => (id.startsWith("GHSA-") ? `https://github.com/advisories/${id}` : `https://osv.dev/vulnerability/${id}`);

const showDate = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore" });

/**
 * For each row that OSV closed (the entries "name (CVE-…)" that are safe and are parts of this kind): the words for Ops, keyed by the CVE number.
 * Example: "OSV.dev GHSA-35jh-r3h4-6jhm fixed in 4.17.21, installed 4.17.21, data from 12 Nov 2026."
 */
export function osvBecause(entries: string[], installed: (name: string) => string[], pick: (name: string, cve: string) => { fixed: string[]; id: string } | undefined, fetchedAt: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of entries) {
    const m = entry.match(/^(.*) \((CVE-[^)]+)\)$/);
    if (!m) continue;
    const found = pick(m[1], m[2]);
    if (!found) continue;
    out[m[2]] = `OSV.dev ${found.id} fixed in ${found.fixed.join(" or ")}, installed ${[...new Set(installed(m[1]))].join(", ")}, data from ${showDate(fetchedAt)}.`;
  }
  return out;
}

/** The sentence a person reads when the OSV data was left out because it is old. */
export const osvStaleReason = (days: number): string => (Number.isFinite(days)
  ? `OSV.dev data is ${days} days old (it could not be read again).`
  : "OSV.dev data has no readable date, or a date in the future (it could not be read again).");
