// The four answers on a pilot inventory (docs/discovery/pilot-plan.md, option A). Pure: no network, no file system.
// The inventory is the one source for "what is installed" and for "what the register says". It is a table that a person brought,
// so every answer names where it came from, and a row that nothing in the inventory can answer goes to a person.

import type { AdvisoryItem } from "./advisory.ts";
import type { Inventory } from "./inventory.ts";
import type { Installed } from "./lab.ts";
import { compareVersions, type MatchResult } from "./match.ts";
import { answerInstalled, answerSilent, readBackAgrees } from "./notice.ts";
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
export function pilotMatch(items: AdvisoryItem[], match: MatchResult, inv: Pick<Inventory, "servers" | "register">): MatchResult {
  const held = new Set([...match.groups.flatMap((g) => g.cves), ...match.needsPerson.flatMap((p) => p.cves), ...(match.handled ?? []).flatMap((h) => h.cves)]);
  const entries = [...new Set(items.filter((i) => !held.has(i.cve)).map((i) => `${i.pkg} (${i.cve})`))];
  const now = installedFrom(inv);
  const fixedOf = (name: string, cve: string) => items.filter((i) => i.pkg === name && i.cve === cve && i.fixedVersion !== "0").map((i) => i.fixedVersion);
  const names = inv.servers.map((s) => s.name);
  // The inventory gives the installed versions, but an inventory has no scanner and no fixed version of its own: the notice is the only source of the fixed
  // version here, so nothing that the scanner would be silent about is called safe. A person checks (Issue #99). More sources: docs/FUTURE.md, row 32.
  const noOtherSource = (): string[] => [];
  const agrees = readBackAgrees(now, noOtherSource, (have, fixed) => { const c = compareVersions(have, fixed); return c !== null && c >= 0; });
  if (inv.register) {
    return { ...match, notHere: [], ...answerSilent(entries, inv.register, names, now, (n) => PACKAGE_NAME.test(n), fixedOf, agrees) };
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
  return { ...match, notHere: [], safe: inst.safe, unchecked: inst.unchecked, register: [...inst.register, ...byName.values()], current: [] };
}
