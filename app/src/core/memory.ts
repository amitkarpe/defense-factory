// Memory: what was already handled. It is read from the log of approved fixes; there is no second store to keep in step.

import type { AdvisoryItem } from "./advisory.ts";
import type { LedgerEntry } from "./ledger.ts";
import type { Handled, MatchResult } from "./match.ts";

/**
 * The advisory items that an earlier approved fix already closed on the servers that run now.
 * A live finding always wins: an item counts as handled only when it needs no fix and no person now.
 * Only the same servers count: a new server with an old name was never fixed.
 * A change that was rolled back is not handled.
 */
export function handledBefore(items: AdvisoryItem[], entries: LedgerEntry[], live: { name: string; launched: string }[], match: MatchResult): Handled[] {
  const open = new Set([...match.groups.flatMap((g) => g.cves), ...match.needsPerson.flatMap((p) => p.cves)]);
  const asked = new Set(items.map((i) => i.cve).filter((c) => !open.has(c)));
  const seen = new Set<string>();
  const found = new Map<string, Handled>();
  const newestFirst = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  for (const e of newestFirst) {
    const p = e.proof;
    if (e.kind !== "approved" || e.mode !== "LAB" || !p) continue;
    for (const r of p.results) {
      if (r.status !== "fixed") continue;
      if (!live.some((s) => s.name === r.server && Date.parse(s.launched) < Date.parse(p.plan.createdAt))) continue;
      for (const cve of r.cves ?? []) {
        if (!asked.has(cve) || seen.has(`${cve}|${r.server}`)) continue;
        seen.add(`${cve}|${r.server}`);
        const key = `${e.id}|${r.pkg}`;
        const h = found.get(key) ?? { pkg: r.pkg, cves: [], servers: [], at: p.finishedAt, entryId: e.id };
        if (!h.cves.includes(cve)) h.cves.push(cve);
        if (!h.servers.includes(r.server)) h.servers.push(r.server);
        found.set(key, h);
      }
    }
  }
  return [...found.values()].sort((a, b) => b.at.localeCompare(a.at) || a.pkg.localeCompare(b.pkg));
}
