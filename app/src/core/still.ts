// Does a proven fix still hold? (Goal W, #612.) Pure and browser-safe. It compares what the servers have now with what the
// proof says was fixed. It changes nothing, closes nothing, and never says "Holds" for a server it could not read.

import { isFixed, type Installed } from "./lab.ts";
import type { TargetResult } from "./run.ts";

export type StillState = "holds" | "gone" | "not-checked";
export const STILL_LABEL: Record<StillState, string> = { holds: "Holds", gone: "No longer holds", "not-checked": "Not checked" };

/** One server and package of the proof, as it was read now. */
export interface StillRow { server: string; pkg: string; cves: string[]; state: StillState; fact: string }
/** The newest check a person asked for, kept on the proof it is about. */
export interface StillCheck { at: string; by: string; state: StillState; rows: StillRow[] }

/** The rows of a proof that a check can ask about: what this product reported as fixed. */
export const provenRows = (results: readonly TargetResult[]): TargetResult[] => results.filter((r) => r.status === "fixed");
export const packagesOf = (r: TargetResult): { name: string; fixed: string }[] => r.packages ?? [{ name: r.pkg, fixed: r.fixedVersion }];

/**
 * One row for each proven server and package. `now` holds only the servers that answered. An answer with no running kernel
 * is a cut or unreadable answer (the fixed command always prints it first): "Not checked", never "Holds".
 */
export function stillRows(results: readonly TargetResult[], now: ReadonlyMap<string, Installed>): StillRow[] {
  return provenRows(results).map((r) => {
    const base = { server: r.server, pkg: r.pkg, cves: r.cves ?? [] };
    const have = now.get(r.server);
    if (!have?.kernel) return { ...base, state: "not-checked" as const, fact: "The server could not be read." };
    const packages = packagesOf(r);
    // A package the fix installed that is missing from the answer may be a cut answer: say "not read", never "Holds".
    const missing = packages.filter((p) => !(have.packages.get(p.name) ?? []).length);
    if (missing.length) return { ...base, state: "not-checked" as const, fact: `${missing.map((p) => p.name).join(", ")} was not in the answer of the server.` };
    const facts = packages.map((p) => {
      const versions = have.packages.get(p.name) ?? [];
      return versions.length ? `${p.name} is ${versions.join(" and ")}, fixed in ${p.fixed}` : p.name;
    });
    if (r.restart) facts.push(`running kernel ${have.kernel}`);
    return { ...base, state: isFixed(packages, !!r.restart, have) ? ("holds" as const) : ("gone" as const), fact: `${facts.join("; ")}.` };
  });
}

/** One state for the whole proof: any row that went back wins; then any row not read; "Holds" only when every row holds. */
export function stillState(rows: readonly StillRow[]): StillState {
  if (rows.some((r) => r.state === "gone")) return "gone";
  return rows.length && rows.every((r) => r.state === "holds") ? "holds" : "not-checked";
}

/**
 * The new check of a proof. A row that was seen to have gone back stays so when this check could not read the server:
 * not reading a server never makes an earlier "No longer holds" go away.
 */
export function stillCheckOf(results: readonly TargetResult[], now: ReadonlyMap<string, Installed>, at: string, by: string, before?: StillCheck): StillCheck {
  const rows = stillRows(results, now).map((r) => {
    if (r.state !== "not-checked") return r;
    const old = before?.rows.find((o) => o.server === r.server && o.pkg === r.pkg && o.state === "gone");
    return old ? { ...old, fact: `${old.fact.replace(/ Not read since\.$/, "")} Not read since.` } : r;
  });
  return { at, by, state: stillState(rows), rows };
}

/** Did the newest check see this server and package gone back? */
export const wentBack = (still: StillCheck | undefined, server: string, pkg: string): boolean =>
  !!still?.rows.some((r) => r.server === server && r.pkg === pkg && r.state === "gone");

/** One sentence for the page and the bridge's own log. */
export function stillText(check: StillCheck): string {
  const count = (s: StillState) => check.rows.filter((r) => r.state === s).length;
  const parts = ([["holds", "hold"], ["gone", "went back"], ["not-checked", "not read"]] as const)
    .filter(([s]) => count(s)).map(([s, word]) => `${count(s)} ${word}`);
  return `${STILL_LABEL[check.state]}. Of ${check.rows.length}: ${parts.join(", ")}. Read only: nothing was changed.`;
}

/** The proofs that "Check all" reads and the Overview counts: fixes made on this Mac, with a fixed server, in the last 90 days. */
export const STILL_DAYS = 90;
export function stillProofs<T extends { kind: string; mode: string; at: string; imported?: string; proof?: { results: readonly TargetResult[] } }>(entries: readonly T[], now: Date): T[] {
  const from = now.getTime() - STILL_DAYS * 24 * 3600_000;
  return entries.filter((e) => e.kind === "approved" && e.mode === "LAB" && !e.imported && !!e.proof && Date.parse(e.at) >= from && provenRows(e.proof.results).length > 0);
}

/** One count for each state of the newest check of those proofs, and the proofs that were never checked. */
export interface StillSummary { total: number; holds: number; gone: number; notChecked: number; unchecked: number; goneIds: string[]; newest: string }
export function stillSummary(entries: readonly { id: string; kind: string; mode: string; at: string; imported?: string; proof?: { results: readonly TargetResult[]; still?: StillCheck } }[], now: Date): StillSummary {
  const out: StillSummary = { total: 0, holds: 0, gone: 0, notChecked: 0, unchecked: 0, goneIds: [], newest: "" };
  for (const e of stillProofs(entries, now)) {
    out.total += 1;
    const s = e.proof?.still;
    if (!s) { out.unchecked += 1; continue; }
    if (s.state === "holds") out.holds += 1;
    else if (s.state === "gone") { out.gone += 1; out.goneIds.push(e.id); }
    else out.notChecked += 1;
    if (s.at > out.newest) out.newest = s.at;
  }
  return out;
}
