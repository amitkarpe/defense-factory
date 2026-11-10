// Memory: what was already handled. It is read from the log of approved fixes; there is no second store to keep in step.

import type { AdvisoryItem } from "./advisory.ts";
import type { LedgerEntry } from "./ledger.ts";
import type { Handled, MatchResult } from "./match.ts";
import type { Before, RegisterRow } from "./register.ts";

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

/**
 * Notice-level memory, with no AI: has an earlier notice already had this CVE with the same outcome?
 * It is asked only about rows that the scanner and the servers are silent about, so it cannot hide a
 * live finding or an old installed package. The join is the CVE number and the outcome; names differ
 * between notices. For a product in the register, the product must be the same too.
 * - "hosted" and "not ours": counts only when a person confirmed it then. No second confirm is needed.
 * - "needs a person": shown with the date it was first seen. It stays open.
 * A row with some known and some new CVE numbers is split in two: the new part is a normal row.
 */
export function seenBefore(rows: RegisterRow[], entries: LedgerEntry[]): RegisterRow[] {
  const confirms = entries.filter((e) => e.mode === "LAB" && (e.kind === "hosted" || e.kind === "not-ours") && e.notice);
  const known = new Map<string, Before>();
  const oldestFirst = entries.filter((e) => e.mode === "LAB" && e.answers?.length).sort((a, b) => a.at.localeCompare(b.at));
  for (const drop of oldestFirst) {
    for (const answer of drop.answers ?? []) {
      for (const row of answer.rows) {
        if (row.outcome !== "hosted" && row.outcome !== "not-ours" && row.outcome !== "person") continue;
        // The newest confirm of that drop for this outcome, if any.
        const ok = row.outcome === "person" ? undefined : confirms.filter((c) => c.notice === drop.id && c.kind === row.outcome).sort((a, b) => a.at.localeCompare(b.at)).pop();
        if (row.outcome !== "person" && !ok) continue; // never confirmed: it does not count
        for (const cve of row.cves) {
          const id = keyOf(row.outcome, cve, row.name);
          // "Needs a person" keeps the first time it was seen. A confirm keeps the newest one.
          if (row.outcome === "person" && known.has(id)) continue;
          known.set(id, { dropId: drop.id, file: answer.file, at: drop.at, ...(ok ? { confirmedAt: ok.at, by: ok.who } : {}) });
        }
      }
    }
  }
  const out: RegisterRow[] = [];
  for (const row of rows) {
    const name = row.product ?? row.name;
    const old = row.cves.filter((c) => known.has(keyOf(row.outcome, c, name)));
    const fresh = row.cves.filter((c) => !old.includes(c));
    if (old.length) {
      // The newest record among the known CVE numbers stands for the row.
      const before = old.map((c) => known.get(keyOf(row.outcome, c, name))!).sort((a, b) => (b.confirmedAt ?? b.at).localeCompare(a.confirmedAt ?? a.at))[0];
      out.push({ ...row, cves: old, before });
    }
    if (fresh.length || !row.cves.length) out.push({ ...row, cves: fresh });
  }
  return out;
}

/** "Not ours" has no product of ours to compare, so the CVE number alone is the key. */
const keyOf = (outcome: string, cve: string, name: string) => (outcome === "not-ours" ? `${outcome}|${cve}` : `${outcome}|${cve}|${name.toLowerCase()}`);
