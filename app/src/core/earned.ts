// Earned automation (Goal 11): a fix type with a clean record can be promoted. A promoted type runs with no Approve.
// Pure rules. The record comes from the log alone, so the page and the bridge read the same facts.

import type { LedgerEntry } from "./ledger.ts";
import type { FixGroup } from "./match.ts";
import { plural } from "./plural.ts";

/**
 * The newest promotion or demotion of a fix type in a log (newest first), or null. The sample page reads its promotion
 * from here, so a reload keeps it, as the Audit line does (validation #91/2).
 */
export function lastPromotion(entries: LedgerEntry[], type: string, mode: LedgerEntry["mode"]): LedgerEntry | null {
  return entries.find((e) => (e.kind === "promoted" || e.kind === "demoted") && e.mode === mode && e.earned?.type === type) ?? null;
}

/** What a fix does on a server. "package": a package update with no restart. "package-restart": the same, then a restart. */
export type FixType = "package" | "package-restart";

export interface FixTypeInfo { id: FixType; name: string; what: string; /** Why this type can never be promoted. Empty when it can. */ never: string }
export const FIX_TYPES: FixTypeInfo[] = [
  { id: "package", name: "Package update, no restart", what: "One fixed command updates the package. The version is read back from the server. Then the scanner looks again.", never: "" },
  { id: "package-restart", name: "Package update with a restart", what: "The same command, then the server restarts.", never: "A person plans a restart. This type always waits for Approve." },
];
export const typeName = (t: FixType): string => FIX_TYPES.find((x) => x.id === t)?.name ?? t;
export const typeOf = (r: { restart?: boolean }): FixType => (r.restart ? "package-restart" : "package");

/** The rule for a clean record: this many fixes in a row, from at least this many runs. */
export const CLEAN_FIXES = 5;
export const CLEAN_RUNS = 2;
/** The limit of a promotion: the most servers that one run with no Approve may touch. */
export const DEFAULT_LIMIT = 2;
export const MAX_LIMIT = 10;

/** On a fix that started with no Approve: which promotion allowed it. */
export interface AutoRun { type: FixType; promotionId: string; promotedBy: string; promotedAt: string }
/** On a "promoted" or "demoted" line. `why` on a demotion: a fix did not hold ("failure"), or a person stopped it ("stopped"). */
export interface EarnedNote { type: FixType; limit?: number; streak?: number; why?: "failure" | "stopped" }

export interface Promotion { entryId: string; at: string; who: string; limit: number; /** Fixes that started with no Approve since. */ runs: number }
export interface TypeRecord extends FixTypeInfo {
  /** Fixes in a row that count: read back from the server and confirmed by the scanner, with nothing bad between them. */
  streak: number;
  /** The runs those fixes came from. */
  streakRuns: number;
  /** Fixes that are done and wait for the scanner. They do not count yet. */
  open: number;
  /** All time: fixes that were read back, runs, runs that did not complete, roll-backs, and what the scanner said about the runs. */
  fixes: number; runs: number; failures: number; rollbacks: number; agreed: number; disagreed: number;
  /** True when the rule is met. */
  clean: boolean;
  /** What set the count back to 0 the last time. */
  lastBreak?: { at: string; why: string };
  /** Set while the type runs with no Approve. */
  promoted?: Promotion;
  /** The last demotion, when the type is not promoted now. */
  demoted?: { at: string; who: string; why: string };
}

interface Step { at: string; apply: (r: TypeRecord) => void }

/**
 * The record of each fix type, from the log. Only lab lines of this Mac count: a sample line and an imported line never do.
 * A fix counts when the server shows the fixed version and the scanner agrees. A fix that did not complete, a roll-back
 * or a scanner that still reports the finding sets the count back to 0, and ends a promotion at once.
 */
/** An automatic run with no proof after this long did not finish (the bridge stopped): its outcome is unknown. */
export const AUTO_RUN_LIMIT_MS = 3 * 3600_000;

/** Automatic runs that have no proof yet. While one is open, no other run starts by itself. */
export const openAutoRuns = (entries: LedgerEntry[], now = new Date()): LedgerEntry[] => entries.filter((e) => e.mode === "LAB" && !e.imported && e.kind === "approved" && e.auto && !e.proof
  && now.getTime() - Date.parse(e.at) <= AUTO_RUN_LIMIT_MS); // an older one is a break in the record instead (earnedRecord)

export function earnedRecord(entries: LedgerEntry[], now = new Date()): TypeRecord[] {
  const mine = entries.filter((e) => e.mode === "LAB" && !e.imported);
  return FIX_TYPES.map((info) => {
    const steps: Step[] = [];
    for (const e of mine) {
      // An automatic run that never wrote its proof: a break in the record, and the end of its promotion (Codex P1 on PR 62).
      if (e.kind === "approved" && !e.proof && e.auto?.type === info.id && now.getTime() - Date.parse(e.at) > AUTO_RUN_LIMIT_MS) {
        const why = "An automatic fix did not finish, so its outcome is unknown.";
        steps.push({ at: e.at, apply: (r) => {
          r.streak = 0; r.streakRuns = 0; r.open = 0; r.lastBreak = { at: e.at, why };
          if (r.promoted) { r.demoted = { at: e.at, who: "Defense Factory, by itself", why }; delete r.promoted; }
        } });
        continue;
      }
      if (e.kind === "approved" && e.proof) {
        const results = e.proof.results.filter((r) => typeOf(r) === info.id);
        if (!results.length) continue;
        const fixed = results.filter((r) => r.status === "fixed").length;
        const rolled = results.filter((r) => r.status === "rolled-back").length;
        const broken = results.some((r) => r.status === "not-fixed" || r.status === "needs-person");
        const scanner = e.proof.scanner?.state;
        const sick = !!e.proof.batches?.some((b) => b.sick?.length); // a server was not healthy after its fix (Goal 17)
        const bad = broken ? "A fix did not complete." : sick ? "A server was not healthy after the fix." : rolled ? "A fix was rolled back." : fixed && scanner === "disagrees" ? "The scanner still reported the finding after the fix." : "";
        steps.push({ at: e.proof.finishedAt, apply: (r) => {
          r.runs += 1; r.fixes += fixed; r.rollbacks += rolled;
          if (fixed && scanner === "agrees") r.agreed += 1;
          if (fixed && scanner === "disagrees") r.disagreed += 1;
          if (r.promoted && e.auto?.promotionId === r.promoted.entryId) r.promoted.runs += 1;
          if (bad) {
            if (broken || sick) r.failures += 1;
            r.streak = 0; r.streakRuns = 0; r.open = 0;
            r.lastBreak = { at: e.proof!.finishedAt, why: bad };
            if (r.promoted) { r.demoted = { at: e.proof!.finishedAt, who: "Defense Factory, by itself", why: bad }; delete r.promoted; }
          } else if (fixed && scanner === "agrees") { r.streak += fixed; r.streakRuns += 1; }
          else if (fixed && scanner === "waiting") r.open += fixed;
        } });
      } else if (e.kind === "promoted" && e.earned?.type === info.id) {
        steps.push({ at: e.at, apply: (r) => { r.promoted = { entryId: e.id, at: e.at, who: e.who, limit: e.earned?.limit ?? DEFAULT_LIMIT, runs: 0 }; delete r.demoted; } });
      } else if (e.kind === "demoted" && e.earned?.type === info.id) {
        steps.push({ at: e.at, apply: (r) => { delete r.promoted; r.demoted = { at: e.at, who: e.who, why: e.outcome }; } });
      }
    }
    const record: TypeRecord = { ...info, streak: 0, streakRuns: 0, open: 0, fixes: 0, runs: 0, failures: 0, rollbacks: 0, agreed: 0, disagreed: 0, clean: false };
    for (const s of steps.sort((a, b) => a.at.localeCompare(b.at))) s.apply(record);
    record.clean = !info.never && record.streak >= CLEAN_FIXES && record.streakRuns >= CLEAN_RUNS;
    return record;
  });
}


/** "8 fixes in a row from 2 runs, each read back from the server and confirmed by the scanner." On sample data the record is invented: it says so, and names no scanner. */
export function recordText(r: TypeRecord, sample = false): string {
  if (sample && r.streak) return `${plural(r.streak, "fix")} in a row from ${plural(r.streakRuns, "run")} (sample record, invented: no server was read and no scanner ran).`;
  if (!r.streak) return r.lastBreak ? `0 fixes in a row. ${r.lastBreak.why} The count started again.` : "No fix of this type yet.";
  return `${plural(r.streak, "fix")} in a row from ${plural(r.streakRuns, "run")}, each read back from the server and confirmed by the scanner.`;
}

/** Why this type cannot be promoted now. Empty when it can. */
export function promoteProblem(r: TypeRecord): string {
  if (r.never) return r.never;
  if (r.promoted) return "This fix type is promoted already.";
  if (r.streak < CLEAN_FIXES) return `The record is not clean yet: ${r.streak} of ${CLEAN_FIXES} fixes in a row.${r.open ? ` ${plural(r.open, "fix")} wait${r.open === 1 ? "s" : ""} for the scanner.` : ""}`;
  if (r.streakRuns < CLEAN_RUNS) return `The record is not clean yet: the fixes must come from at least ${CLEAN_RUNS} runs.`;
  return "";
}

/**
 * The fixes of a dropped notice that may start with no Approve, for a promoted "package" type.
 * All or nothing: when one fix of the notice needs a restart or is critical, or the notice touches more servers
 * than the limit, nothing starts by itself and `why` says so. Then the whole notice waits for Approve, as before.
 */
export function autoPick(groups: FixGroup[], limit: number): { groups: FixGroup[]; why: string } {
  if (!groups.length) return { groups: [], why: "" };
  const wait = (reason: string) => ({ groups: [], why: `Not started by itself: ${reason} This notice waits for Approve.` });
  if (groups.some((g) => g.critical)) return wait("it has a critical fix.");
  if (groups.some((g) => g.restart)) return wait("it has a fix that needs a restart.");
  const servers = new Set(groups.flatMap((g) => g.servers.map((s) => s.name))).size;
  if (servers > limit) return wait(`it touches ${plural(servers, "server")}, and the limit of the promotion is ${limit}.`);
  return { groups, why: "" };
}
