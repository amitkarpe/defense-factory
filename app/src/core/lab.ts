// Matching against real findings from the lab (Amazon Inspector), instead of sample servers.
// The join is the CVE number: a server is affected when the scanner lists that CVE on it.

import type { AdvisoryItem, Severity } from "./advisory.ts";
import { howFixed, type FixGroup, type MatchResult, type PersonItem, type Urgency } from "./match.ts";
import { compareVersionRelease, parseEvr, showEvr, stricter } from "./rpm.ts";

/** One scanner finding, reduced to what the page needs. */
export interface Finding {
  server: string;
  cve: string;
  severity: Severity;
  packages: { name: string; installed: string; fixed: string }[];
  /** Goal H (#551): the packages of this CVE that the scanner gives no fixed version for (all of them, also next to packages that have a fix). */
  unfixedPackages?: string[];
}

export interface LabServer { name: string; online: boolean; scanned: boolean; findings: number; launched: string }

/** Updates of these packages take effect only after a restart. */
export const RESTART_PACKAGE = /^(kernel|kernel-.+|microcode_ctl|linux-firmware.*|amd-ucode-firmware|grub2.*|dracut.*)$/;

const RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };
const urgencyOf = (s: Severity): Urgency => (s === "critical" ? "urgent" : s === "high" || s === "unknown" ? "soon" : "routine");

interface Building {
  lead: string; top: Severity; cves: Set<string>; restart: boolean;
  /** package name -> highest fixed version seen */
  fixed: Map<string, string>;
  /** server name -> installed version of the lead package */
  servers: Map<string, string>;
}

function higher(a: string | undefined, b: string): string {
  if (!a) return b;
  return stricter(a, b);
}

/**
 * Builds the fix groups for the advisory rows that the scanner confirms.
 * One group per package family. Groups that need a restart are marked, so the
 * page can show them apart and leave them unticked.
 */
export function matchFindings(items: AdvisoryItem[], findings: Finding[]): MatchResult {
  const byCve = new Map<string, Finding[]>();
  for (const f of findings) {
    const list = byCve.get(f.cve);
    if (list) list.push(f); else byCve.set(f.cve, [f]);
  }

  const groups = new Map<string, Building>();
  const notHere = new Set<string>();
  const noFix = new Map<string, PersonItem>();

  for (const item of items) {
    const hits = byCve.get(item.cve);
    if (!hits?.length) { notHere.add(`${item.pkg} (${item.cve})`); continue; }
    for (const f of hits) {
      // The scanner sees it, but there is nothing to install yet: one watch entry for each package with no fix.
      const unfixed = f.unfixedPackages?.length ? f.unfixedPackages : f.packages.length ? [] : [item.pkg];
      for (const name of unfixed) {
        const key = `${f.server}|${name.toLowerCase()}`;
        const open = noFix.get(key);
        if (open) {
          if (!open.cves.includes(f.cve)) open.cves.push(f.cve);
          if (open.severity && RANK[f.severity] > RANK[open.severity]) open.severity = f.severity;
        } else noFix.set(key, { server: f.server, pkg: name, reason: "No fixed version exists yet.", cves: [f.cve], noFix: true, severity: f.severity });
      }
      if (!f.packages.length) continue;
      const names = f.packages.map((p) => p.name);
      // The group is named after the advisory's package when the scanner lists it, else the shortest name.
      const lead = names.find((n) => n.toLowerCase() === item.pkg.toLowerCase()) ?? [...names].sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
      let g = groups.get(lead);
      if (!g) { g = { lead, top: "unknown", cves: new Set(), restart: false, fixed: new Map(), servers: new Map() }; groups.set(lead, g); }
      g.cves.add(f.cve);
      const sev = RANK[f.severity] >= RANK[item.severity] ? f.severity : item.severity;
      if (RANK[sev] > RANK[g.top]) g.top = sev;
      for (const p of f.packages) {
        g.fixed.set(p.name, higher(g.fixed.get(p.name), p.fixed));
        if (RESTART_PACKAGE.test(p.name)) g.restart = true;
      }
      const leadPkg = f.packages.find((p) => p.name === lead) ?? f.packages[0];
      g.servers.set(f.server, leadPkg.installed);
    }
  }

  const order: Record<Urgency, number> = { urgent: 0, soon: 1, routine: 2 };
  const result: FixGroup[] = [...groups.values()].map((g) => {
    const target = showEvr(parseEvr(g.fixed.get(g.lead) ?? [...g.fixed.values()][0]));
    const installed = [...new Set(g.servers.values())].map((v) => showEvr(parseEvr(v))).join(" and ");
    const extra = g.fixed.size > 1 ? ` ${g.fixed.size} related packages are updated together.` : "";
    return {
      id: `${g.lead}@${target}`,
      pkg: g.lead,
      fixedVersion: target,
      urgency: urgencyOf(g.top),
      cves: [...g.cves].sort(),
      servers: [...g.servers].map(([name, inst]) => ({ name, installed: showEvr(parseEvr(inst)) })).sort((a, b) => a.name.localeCompare(b.name)),
      why: `${g.lead} ${installed} is installed. The scanner confirms it is affected; the fix is ${target} or newer.${extra}` +
        (g.restart ? " The fix takes effect after a restart." : ""),
      restart: g.restart,
      how: howFixed(g.lead, undefined, true, g.restart),
      packages: [...g.fixed].map(([name, fixed]) => ({ name, fixed })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }).sort((a, b) => Number(a.restart) - Number(b.restart) || order[a.urgency] - order[b.urgency] || a.pkg.localeCompare(b.pkg));

  return { groups: result, needsPerson: [...noFix.values()].sort((a, b) => a.server.localeCompare(b.server)), notHere: [...notHere].sort() };
}

/** What a server says is installed right now: the answer of the check command. */
export interface Installed {
  kernel: string; packages: Map<string, string[]>;
  /** A name from a notice -> the versions of the installed packages that provide it ("curl" is curl-minimal on Amazon Linux 2023). */
  provided?: Map<string, string[]>;
}

/** The installed versions for a name from a notice: the package of that name, or else what provides that name. */
export function versionsOf(now: Installed, name: string): string[] {
  for (const n of new Set([name, name.toLowerCase()])) {
    const own = now.packages.get(n) ?? [];
    if (own.length) return own;
    const other = now.provided?.get(n) ?? [];
    if (other.length) return other;
  }
  return [];
}

/** True when every named package is at its fixed version or newer, and, for restart fixes, the running kernel is too. */
export function isFixed(packages: { name: string; fixed: string }[], restart: boolean, now: Installed): boolean {
  for (const p of packages) {
    const have = now.packages.get(p.name) ?? [];
    // A package that is not installed any more is not affected any more.
    if (have.length && !have.some((v) => compareVersionRelease(parseEvr(v), parseEvr(p.fixed)) >= 0)) return false;
  }
  if (restart && now.kernel) {
    const kernel = packages.find((p) => p.name === "kernel");
    if (kernel && compareVersionRelease(parseEvr(now.kernel), parseEvr(kernel.fixed)) < 0) return false;
  }
  return true;
}

/**
 * The scanner can be up to half an hour behind. This removes servers that the
 * scanner still lists but that already have the fixed version installed.
 * A server we could not ask stays in the list.
 */
export function dropAlreadyFixed(match: MatchResult, now: Map<string, Installed>): MatchResult {
  const done: string[] = [];
  const groups: FixGroup[] = [];
  for (const g of match.groups) {
    const servers = g.servers.filter((s) => {
      const state = now.get(s.name);
      return !(state && isFixed(g.packages ?? [{ name: g.pkg, fixed: g.fixedVersion }], !!g.restart, state));
    });
    if (servers.length < g.servers.length) done.push(`${g.pkg} on ${g.servers.filter((s) => !servers.includes(s)).map((s) => s.name).join(", ")}`);
    if (servers.length) groups.push({ ...g, servers });
  }
  return { ...match, groups, alreadyFixed: done };
}

/**
 * A guard against a false "all clear". The scanner needs time on a new server, and its list can be
 * incomplete. For every advisory row and server where the scanner has no finding, compare the installed
 * version with the advisory's fixed version. If it is older, a person must look: nothing is offered,
 * and nothing is called safe.
 */
export function olderThanAdvisory(items: AdvisoryItem[], findings: Finding[], now: Map<string, Installed>): PersonItem[] {
  const seen = new Set(findings.map((f) => `${f.server}|${f.cve}`));
  const out = new Map<string, PersonItem>();
  for (const item of items) {
    for (const [server, state] of now) {
      if (seen.has(`${server}|${item.cve}`)) continue;
      const have = versionsOf(state, item.pkg);
      if (!have.length || have.some((v) => compareVersionRelease(parseEvr(v), parseEvr(item.fixedVersion)) >= 0)) continue;
      const key = `${server}|${item.pkg}`;
      const open = out.get(key);
      if (open) { if (!open.cves.includes(item.cve)) open.cves.push(item.cve); continue; }
      out.set(key, { server, pkg: item.pkg, cves: [item.cve],
        reason: `The scanner shows no finding, but ${showEvr(parseEvr(have[have.length - 1]))} is older than the advisory's ${item.fixedVersion}.` });
    }
  }
  return [...out.values()].sort((a, b) => a.server.localeCompare(b.server) || a.pkg.localeCompare(b.pkg));
}

/**
 * One row per server and package (validation #61/1 and #61/2). The scanner can list a package on a server for one CVE
 * and be silent about another CVE of the same package. Then the server is in a fix group already: the silent CVE joins
 * that group, and the group's target is raised to the advisory's fixed version when that is newer. The check after the
 * fix reads the version again, so the item is closed by the same fix, or stays open as "still affected". It is never
 * both fixed and "needs a person". Items for a server and package with no fix group stay as they are.
 */
export function foldBehind(match: MatchResult, behind: PersonItem[], items: AdvisoryItem[]): { match: MatchResult; behind: PersonItem[] } {
  const groups = match.groups.map((g) => ({ ...g, cves: [...g.cves], packages: g.packages?.map((p) => ({ ...p })) }));
  const left: PersonItem[] = [];
  for (const p of behind) {
    const pkg = p.pkg.toLowerCase();
    // The group of this package, by its name: the same name, or a package of the same family ("curl-minimal" for "curl").
    // A shared CVE number is not enough: one CVE can be in another package that bundles this one.
    const same = (name: string) => { const n = name.toLowerCase(); return n === pkg || n.startsWith(`${pkg}-`); };
    const g = groups.find((x) => x.servers.some((s) => s.name === p.server) && (same(x.pkg) || !!x.packages?.some((q) => same(q.name))));
    if (!g) { left.push(p); continue; }
    for (const c of p.cves) if (!g.cves.includes(c)) g.cves.push(c);
    g.cves.sort();
    const want = items.filter((i) => i.pkg.toLowerCase() === pkg && p.cves.includes(i.cve)).map((i) => i.fixedVersion)
      .reduce<string | undefined>((a, b) => higher(a, b), undefined);
    // The package the advisory names is raised: its own entry, else the lead of its family (Codex P1 on PR 63).
    const own = g.packages?.find((q) => q.name.toLowerCase() === pkg) ?? (same(g.pkg) ? g.packages?.find((q) => q.name === g.pkg) : undefined)
      ?? g.packages?.find((q) => same(q.name));
    const now = own?.fixed ?? g.fixedVersion;
    if (want && compareVersionRelease(parseEvr(want), parseEvr(now)) > 0) {
      if (own) own.fixed = want;
      else g.packages = [...(g.packages ?? []), { name: g.pkg, fixed: want }];
      if (!own || own.name === g.pkg) g.fixedVersion = showEvr(parseEvr(want));
      g.why = `${g.why} The advisory asks for ${own?.name ?? g.pkg} ${showEvr(parseEvr(want))} or newer, so that is the target.`;
    }
  }
  return { match: { ...match, groups }, behind: left };
}
