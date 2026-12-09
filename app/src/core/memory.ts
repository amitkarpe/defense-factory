// Memory: what was already handled. It is read from the log of approved fixes; there is no second store to keep in step.

import { wentBack } from "./still.ts";
import type { AdvisoryItem, Severity } from "./advisory.ts";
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
    // Goal W (#612): one fix can have two packages for one CVE; if either went back, the CVE on that server is not handled by this fix, in any order of the rows.
    const back = new Set<string>();
    if (!e.imported) for (const r of p.results) if (r.status === "fixed" && wentBack(p.still, r.server, r.pkg)) for (const cve of r.cves ?? []) back.add(`${cve}|${r.server}`);
    for (const r of p.results) {
      if (r.status !== "fixed") continue;
      if (!live.some((s) => s.name === r.server && Date.parse(s.launched) < Date.parse(p.plan.createdAt))) continue;
      // Goal W (#612): a later check saw this one gone back. It is not "handled", and an older fix of the same CVE does not stand in for it.
      for (const cve of r.cves ?? []) if (back.has(`${cve}|${r.server}`)) seen.add(`${cve}|${r.server}`);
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
 * Memory on sample data. The sample servers are invented and a sample fix changes nothing, so their versions never move.
 * A server counts as handled for a group when an earlier sample fix confirmed that same package, version and every CVE of the group on it.
 * The CVE matters: the same package at the same version can have a CVE that was never asked, and that one stays open.
 * The rest of the group stays on the list, ticked as usual. A skipped group was never fixed, so it stays open.
 */
export function sampleHandled(match: MatchResult, entries: LedgerEntry[]): MatchResult {
  const done = new Map<string, { at: string; entryId: string; by: string; result: string }>();
  const skipped = new Map<string, string>();
  for (const e of [...entries].sort((a, b) => a.at.localeCompare(b.at))) {
    if (e.kind !== "approved" || e.mode !== "MOCK" || !e.proof) continue;
    for (const r of e.proof.results) if (r.status === "fixed") for (const cve of r.cves ?? []) done.set(`${r.server}|${r.pkg.toLowerCase()}|${r.fixedVersion}|${cve.toUpperCase()}`, { at: e.proof.finishedAt, entryId: e.id, by: e.who, result: e.outcome });
    for (const l of e.proof.leftOut ?? []) if (l.kind === "skipped") skipped.set(l.what.toLowerCase(), e.proof.finishedAt);
  }
  const handled: Handled[] = [];
  const groups = match.groups.flatMap((g) => {
    // Handled only when every CVE of the group was fixed on that server (a group with no CVE number is never handled).
    // The CVEs may have been fixed by different fixes: each fix gets its own line, with only its own CVEs and servers.
    const before = g.servers.map((s) => {
      const each = g.cves.map((cve) => done.get(`${s.name}|${g.pkg.toLowerCase()}|${g.fixedVersion}|${cve.toUpperCase()}`));
      return { s, each: g.cves.length > 0 && each.every((d) => d) ? each.map((d) => d!) : undefined };
    });
    const byFix = new Map<string, { d: { at: string; by: string; result: string }; cves: Set<string>; servers: Set<string> }>();
    for (const b of before) b.each?.forEach((d, i) => {
      const f = byFix.get(d.entryId) ?? { d, cves: new Set<string>(), servers: new Set<string>() };
      f.cves.add(g.cves[i]);
      f.servers.add(b.s.name);
      byFix.set(d.entryId, f);
    });
    for (const [entryId, f] of byFix) handled.push({ pkg: g.pkg, cves: g.cves.filter((c) => f.cves.has(c)), servers: g.servers.map((s) => s.name).filter((n) => f.servers.has(n)), at: f.d.at, entryId, by: f.d.by, result: f.d.result });
    const open = before.filter((b) => !b.each).map((b) => b.s);
    const skippedAt = skipped.get(`${g.pkg} → ${g.fixedVersion}`.toLowerCase());
    return open.length ? [{ ...g, servers: open, ...(skippedAt ? { skippedAt } : {}) }] : [];
  });
  return { ...match, groups, ...(handled.length ? { handled: handled.sort((a, b) => b.at.localeCompare(a.at) || a.pkg.localeCompare(b.pkg)) } : {}) };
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
/** `testMode`: the bridge runs with test approvals. Only then does a test confirmation count; a person's always does (Codex P1 on PR 40). */
export function seenBefore(rows: RegisterRow[], entries: LedgerEntry[], testMode = false): RegisterRow[] {
  const confirms = entries.filter((e) => e.mode === "LAB" && (e.kind === "hosted" || e.kind === "not-ours") && e.notice && (e.approval !== "TEST" || testMode));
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

// ---------- the same advice in other words (a notice with no CVE number) ----------

/** An earlier notice, as far as the comparison needs it. */
export interface EarlierNotice {
  dropId: string; file: string; at: string; summary: string;
  items: { cve: string; pkg: string; fixedVersion: string; severity: Severity }[];
}

/**
 * The earlier notices to compare a new notice with, at most `max`: the ones that came up most recently. Lab lines only.
 * Notices with the same CVE numbers count once, and the first one received is the record (names differ between
 * notices; CVE numbers do not). A notice that was itself only matched to an earlier one by the agent is left out.
 */
export function earlierNotices(entries: LedgerEntry[], max = 5): EarlierNotice[] {
  const byCves = new Map<string, EarlierNotice>(); // insertion order: most recently seen first
  for (const e of [...entries].sort((a, b) => b.at.localeCompare(a.at))) {
    if (e.mode !== "LAB" || !e.answers) continue;
    for (const a of e.answers) {
      if (!a.items?.length || a.sameAs) continue;
      const id = [...new Set(a.items.map((i) => i.cve))].sort().join(",");
      // Going back in time: an older notice with the same CVE numbers replaces the newer one as the record.
      byCves.set(id, { dropId: e.id, file: a.file, at: e.at, summary: a.summary ?? "", items: a.items });
    }
  }
  return [...byCves.values()].slice(0, max);
}

export interface Compared { match: "same" | "different" | "not-sure"; /** Index into the list of earlier notices; -1 unless "same". */ index: number; reason: string }

/** Reads the AI agent's answer to a comparison. Only a clear "same" with a valid number counts as same. */
export function readCompare(answer: unknown, count: number, reason = ""): Compared {
  const a = (answer && typeof answer === "object" ? answer : {}) as Record<string, unknown>;
  const n = typeof a.n === "number" ? a.n : Number.NaN;
  if (a.match === "same" && Number.isInteger(n) && n >= 1 && n <= count) return { match: "same", index: n - 1, reason };
  if (a.match === "different") return { match: "different", index: -1, reason };
  return { match: "not-sure", index: -1, reason };
}
