// Matches advisory rows against a server inventory and prepares the fix groups.
// In step 1 the inventory is sample data. Later the real answer comes from the
// lab (Amazon Inspector and Systems Manager), not from this version maths.

import type { AdvisoryItem, Severity } from "./advisory.ts";
import type { RegisterRow } from "./register.ts";

/** `via` names how the package is installed when it is not an OS package, for example "npm" for a JavaScript library. */
export interface InstalledPackage { name: string; version: string; via?: "npm" | "pip" | "maven" }

/** One line for the card and the proof: how this fix is done on a server (validation #56/9). */
export function howFixed(pkg: string, via?: InstalledPackage["via"], lab = false, restart = false): string {
  // The run goes in batches (Goal 17), so the row must not say "one server at a time" (validation #75/3).
  // How many servers and batches there are depends on what is ticked, so the row names no number: the plan is shown by the Approve button (validation #91, Low).
  if (lab) return `AWS Systems Manager runs the fixed update command (dnf) in batches, with a health check after each${restart ? ". It restarts each server," : ","} then reads the version back.`;
  if (via) return `${pkg} is a library of the app, installed with ${via}. The app's ${via} package is updated, then the version is read back.`;
  return `${pkg} is an OS package. The package manager (dnf) updates it, then the version is read back.`;
}
export interface Server { name: string; os: string; packages: InstalledPackage[] }

export type Urgency = "urgent" | "soon" | "routine";

export interface FixGroup {
  id: string;
  pkg: string;
  fixedVersion: string;
  urgency: Urgency;
  cves: string[];
  /** Servers in this group, with the version each one has now. */
  servers: { name: string; installed: string }[];
  /** One plain sentence, shown only when the user asks why. */
  why: string;
  /** True when the fix takes effect only after a restart. Such groups start unticked. */
  restart?: boolean;
  /** Every package the fix updates, with its fixed version. Absent on sample data. */
  packages?: { name: string; fixed: string }[];
  /** How the fix is done on a server, in one line. */
  how?: string;
  /** When an earlier fix left this group out on purpose. It is still open. Sample data only. */
  skippedAt?: string;
  /** Set when the fix is critical (Goal 8): why, in one or two sentences. With a people list it needs two approvals. Lab only. */
  critical?: string;
}

export interface PersonItem { server: string; pkg: string; reason: string; cves: string[]; /** Goal H (#551): the scanner lists no fixed version; its rating. */ noFix?: true; severity?: Severity }

/**
 * How many items need a person: one per package, however many servers have it. The page lists each server on its own line,
 * but the headline and the counters count items, so they show the same number (validation #64/3).
 */
export const personItems = (items: PersonItem[]): number => new Set(items.map((p) => p.pkg.toLowerCase())).size;

/**
 * Does a fix group answer for this advisory row? A group that the scanner made (it lists `packages`) names the affected packages itself, so its CVE numbers are
 * enough. A group made from the notice and the inventory holds ONE package: another package of the same CVE number is not covered by it (Issue #119, F2).
 */
export const groupCovers = (g: FixGroup, item: { pkg: string; cve: string }): boolean =>
  g.cves.includes(item.cve) && (!!g.packages || g.pkg.toLowerCase() === item.pkg.toLowerCase());

/** Does a person item hold this advisory row? Its package and its CVE number must both be the row's. */
export const personCovers = (p: PersonItem, item: { pkg: string; cve: string }): boolean =>
  p.cves.includes(item.cve) && p.pkg.toLowerCase() === item.pkg.toLowerCase();

/** An advisory item that an earlier approved fix already closed. Lab only. */
export interface Handled { pkg: string; cves: string[]; servers: string[]; /** When that fix finished. */ at: string; /** The log line that holds its proof. */ entryId: string; /** Sample only: who gave the approval, and what that fix ended in (the log line's words). */ by?: string; result?: string }

export interface MatchResult {
  groups: FixGroup[];
  needsPerson: PersonItem[];
  /** Advisory packages that no server has. */
  notHere: string[];
  /** Fixes that are already installed, although the scanner still lists them. Lab only. */
  alreadyFixed?: string[];
  /** True when a server has an older version than the advisory asks for, but the scanner lists nothing. Lab only. */
  scannerBehind?: boolean;
  /** Items that were handled before, with the date and the proof. They start no new task. Lab only. */
  handled?: Handled[];
  /** What the product register says about rows that no server has a finding for. Lab only, when a register exists. */
  register?: RegisterRow[];
  /** Products that we run, where the register's version is at or above the fixed version of the notice (Goal 18). No action. */
  current?: RegisterRow[];
  /** Rows for a package that is installed and already on a safe version: "name (CVE-…)". Lab only, with a register. */
  safe?: string[];
  /** For a safe row that another source than the notice closed: where the fixed version came from, what is installed, how old the feed is. Keyed by CVE number. */
  safeBecause?: Record<string, string>;
  /** Rows that could not be checked on the servers (none online, or one did not answer): "name (CVE-…)". Never called "not ours". */
  unchecked?: string[];
}

/** Packages whose update needs a restart. A person plans those. */
const RESTART_PACKAGES = /^(kernel|kernel-.+|linux-image.*|linux-kernel)$/i;

const RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, unknown: 2 };

function urgencyOf(severity: Severity): Urgency {
  if (severity === "critical") return "urgent";
  if (severity === "high" || severity === "unknown") return "soon";
  return "routine";
}

/**
 * Compares two version strings. Returns -1, 0 or 1, or null when the two
 * cannot be compared safely. A null always goes to a person.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const split = (v: string) => v.replace(/^\d+:/, "").split(/[.\-+~_]/).filter((p) => p !== "");
  const pa = split(a);
  const pb = split(b);
  if (!pa.length || !pb.length || !/^\d/.test(pa[0]) || !/^\d/.test(pb[0])) return null;
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] ?? "0";
    const y = pb[i] ?? "0";
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      const d = Number(x) - Number(y);
      if (d !== 0) return d < 0 ? -1 : 1;
    } else if (nx !== ny) {
      return null; // a number against letters: do not guess
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

export function matchAdvisory(items: AdvisoryItem[], servers: Server[]): MatchResult {
  const groups = new Map<string, FixGroup & { top: Severity }>();
  const person = new Map<string, PersonItem>();
  const notHere = new Set<string>();

  for (const item of items) {
    let found = false;
    for (const server of servers) {
      const installed = server.packages.find((p) => p.name.toLowerCase() === item.pkg.toLowerCase());
      if (!installed) continue;
      found = true;
      const cmp = compareVersions(installed.version, item.fixedVersion);
      if (cmp !== null && cmp >= 0) continue; // already on a safe version

      let reason = "";
      if (cmp === null) reason = `We could not compare version ${installed.version} with ${item.fixedVersion}.`;
      else if (RESTART_PACKAGES.test(item.pkg)) reason = "This update needs a restart window.";

      if (reason) {
        const key = `${server.name}|${item.pkg.toLowerCase()}`;
        const existing = person.get(key);
        if (existing) { if (!existing.cves.includes(item.cve)) existing.cves.push(item.cve); }
        else person.set(key, { server: server.name, pkg: item.pkg, reason, cves: [item.cve] });
        continue;
      }

      const id = `${item.pkg.toLowerCase()}@${item.fixedVersion}`;
      let group = groups.get(id);
      if (!group) {
        group = { id, pkg: item.pkg, fixedVersion: item.fixedVersion, urgency: "routine", cves: [], servers: [], why: "", how: howFixed(item.pkg, installed.via), top: "low" };
        groups.set(id, group);
      }
      if (!group.cves.includes(item.cve)) group.cves.push(item.cve);
      if (!group.servers.some((s) => s.name === server.name)) group.servers.push({ name: server.name, installed: installed.version });
      if (RANK[item.severity] > RANK[group.top]) group.top = item.severity;
    }
    if (!found) notHere.add(item.pkg);
  }

  const order: Record<Urgency, number> = { urgent: 0, soon: 1, routine: 2 };
  const result: FixGroup[] = [...groups.values()].map(({ top, ...g }) => {
    const list = [...new Set(g.servers.map((s) => s.installed))];
    const versions = list.join(" and ");
    return {
      ...g,
      urgency: urgencyOf(top),
      servers: g.servers.sort((a, b) => a.name.localeCompare(b.name)),
      why: `${g.pkg} ${versions} ${list.length === 1 ? "is" : "are"} installed. The advisory says versions below ${g.fixedVersion} are affected.`,
    };
  }).sort((a, b) => order[a.urgency] - order[b.urgency] || a.pkg.localeCompare(b.pkg));

  return {
    groups: result,
    needsPerson: [...person.values()].sort((a, b) => a.server.localeCompare(b.server)),
    notHere: [...notHere].sort(),
  };
}

/** Counts distinct servers across the chosen groups. */
export function countServers(groups: FixGroup[]): number {
  return new Set(groups.flatMap((g) => g.servers.map((s) => s.name))).size;
}
