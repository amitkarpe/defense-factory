// Earned automation (Goal 11): a fix type with a clean record can be promoted. A promoted type runs with no Approve.
// Pure rules. The record comes from the log alone, so the page and the bridge read the same facts.

import type { LedgerEntry } from "./ledger.ts";
import { readBackOf, unreadServers, type PatchProof } from "./patching.ts";
import type { FixGroup } from "./match.ts";
import { plural } from "./plural.ts";
import { ruleProofOk } from "./rules.ts";

/**
 * The newest promotion or demotion of a fix type in a log (newest first), or null. The sample page reads its promotion
 * from here, so a reload keeps it, as the Audit line does (validation #91/2).
 */
export function lastPromotion(entries: LedgerEntry[], type: string, mode: LedgerEntry["mode"]): LedgerEntry | null {
  return entries.find((e) => (e.kind === "promoted" || e.kind === "demoted") && e.mode === mode && e.earned?.type === type) ?? null;
}

/**
 * What a fix does. "package": a package update with no restart. "package-restart": the same, then a restart.
 * Goal 32: "weekly-patch" (the weekly Patch Manager install, no restart), "monthly-image" (the monthly copy of the patched builder to an image),
 * "rule-fix" (the fixed fixes for failed Prowler rules on this project's own resources).
 */
export type FixType = "package" | "package-restart" | "weekly-patch" | "monthly-image" | "rule-fix";

export interface FixTypeInfo {
  id: FixType; name: string; what: string;
  /** Why this type can never be promoted. Empty when it can. */
  never: string;
  /** What the limit of a promotion counts: "at most 2 servers in one run". */
  unit: string;
  /** The fixed limits of an automatic run, in one sentence for the page and the log. */
  terms: string;
  /** What reads the result back: the word for "the scanner agrees" on this type. */
  reader: string;
  /** When a fix of this type starts by itself, after promotion. */
  when: string;
}
export const FIX_TYPES: FixTypeInfo[] = [
  { id: "package", name: "Package update, no restart", what: "One fixed command updates the package. The version is read back from the server. Then the scanner looks again.", never: "", unit: "server", reader: "the scanner", when: "starts when its notice is dropped",
    terms: "Never a critical fix. Never a fix that needs a restart. Never while other work runs on the servers." },
  { id: "package-restart", name: "Package update with a restart", what: "The same command, then the server restarts.", never: "A person plans a restart. This type always waits for Approve.", unit: "server", reader: "the scanner", when: "starts when its notice is dropped",
    terms: "Never a critical fix. Never a fix that needs a restart. Never while other work runs on the servers." },
  { id: "weekly-patch", name: "Weekly patches, no restart", what: "After the weekly scan, Patch Manager installs the approved patches one server at a time, with no restart. Its own state is read back from AWS.", never: "", unit: "server", reader: "Patch Manager", when: "starts after a weekly scan that ended with no problem",
    terms: "Never an install with a restart. Never while other work runs on the servers. It starts after a scan that ended with no problem." },
  { id: "monthly-image", name: "Monthly image", what: "A patched lab server is copied to a new image once a month. The builder restarts once. Servers are not replaced.", never: "", unit: "image", reader: "AWS", when: "starts after a weekly install, when the newest image is a month old",
    terms: "Never a replace of servers (that always waits for Approve). Only when the builder misses no patch and the last image is a month old. Never while other work runs." },
  { id: "rule-fix", name: "Rule fixes", what: "The fixed fixes for failed Prowler rules on this project's own resources. Prowler checks the same rules again.", never: "", unit: "fix", reader: "Prowler", when: "starts after a rule check that ended with no problem",
    terms: "Never a rule of critical severity. Only this project's own resources. Never while other work runs." },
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

/** A rule fix that fixed something, but whose recheck neither shows a pass nor a failed rule (the rule is gone from the recheck): not proven yet, so the run stays open (to the 3-hour limit). */
const ruleWaiting = (p: NonNullable<LedgerEntry["rules"]>): boolean =>
  p.results.some((r) => r.status === "fixed") && !p.results.some((r) => r.status !== "fixed") && !p.rows.some((r) => r.picked && r.after === "FAIL") && !ruleProofOk(p);

/**
 * A weekly install that went well on every server: only then may the next step (the monthly image) start by itself.
 * Each server's command must have succeeded AND Patch Manager's read-back must be this run's (see readBackOf) with no patch missing or failed.
 * A partial, failed, stale or missing read-back starts nothing.
 */
export const cleanInstall = (proof: Pick<PatchProof, "results" | "after" | "startedAt" | "finishedAt">): boolean =>
  proof.results.length > 0 && proof.results.every((r) => r.status === "installed")
    && unreadServers(proof).length === 0 && proof.after.every((s) => !proof.results.some((r) => r.server === s.server) || (s.missing === 0 && s.failed === 0));

/** The proof that an entry of a fix type is finished: its own result. An automatic run without one is still open, or never finished. */
const hasResult = (e: LedgerEntry): boolean => e.kind === "approved" ? !!e.proof : e.kind === "patched" ? !!e.patch : e.kind === "image-made" ? !!e.made : e.kind === "rule-fix" ? !!e.rules && !ruleWaiting(e.rules) : true;
const RUNS: LedgerEntry["kind"][] = ["approved", "patched", "image-made", "rule-fix"];

/** Automatic runs that have no proof yet. While one is open, no other run starts by itself. */
export const openAutoRuns = (entries: LedgerEntry[], now = new Date()): LedgerEntry[] => entries.filter((e) => e.mode === "LAB" && !e.imported && RUNS.includes(e.kind) && e.auto && !hasResult(e)
  && now.getTime() - Date.parse(e.at) <= AUTO_RUN_LIMIT_MS); // an older one is a break in the record instead (earnedRecord)

/** What one finished run says about one fix type. `read`: what read the result back (the scanner, Patch Manager, AWS, Prowler). */
interface Outcome { at: string; fixed: number; rolled: number; broken: boolean; sick: boolean; read?: "agrees" | "disagrees" | "waiting" | "not-checked"; bad: string }

/** The outcome of a package run (the scanner reads it back), or null when the run has no fix of this type. */
function packageOutcome(e: LedgerEntry, type: FixType): Outcome | null {
  if (e.kind !== "approved" || !e.proof) return null;
  const results = e.proof.results.filter((r) => typeOf(r) === type);
  if (!results.length) return null;
  const fixed = results.filter((r) => r.status === "fixed").length;
  const rolled = results.filter((r) => r.status === "rolled-back").length;
  const broken = results.some((r) => r.status === "not-fixed" || r.status === "needs-person");
  const read = e.proof.scanner?.state;
  const sick = !!e.proof.batches?.some((b) => b.sick?.length); // a server was not healthy after its fix (Goal 17)
  const bad = broken ? "A fix did not complete." : sick ? "A server was not healthy after the fix." : rolled ? "A fix was rolled back." : fixed && read === "disagrees" ? "The scanner still reported the finding after the fix." : "";
  return { at: e.proof.finishedAt, fixed, rolled, broken, sick, read, bad };
}

/** Goal 32: the outcome of a weekly patch install (no restart), a monthly image copy or a rule fix. Each one is read back from its own source. */
function otherOutcome(e: LedgerEntry, type: FixType): Outcome | null {
  if (type === "weekly-patch" && e.kind === "patched" && e.patch && !e.patch.restart) {
    const p = e.patch, fixed = p.results.filter((r) => r.status === "installed").length;
    const broken = p.results.some((r) => r.status !== "installed");
    const installed = new Set(p.results.filter((r) => r.status === "installed").map((r) => r.server));
    // Only a read-back of this run counts: Patch Manager lists a patch as missing or failed on a fresh state (disagrees), or the state is old, a scan or missing (not checked).
    const left = p.after.some((s) => installed.has(s.server) && readBackOf(s, p) && (s.missing > 0 || s.failed > 0));
    const unread = unreadServers(p).length > 0;
    return { at: p.finishedAt, fixed, rolled: 0, broken, sick: false, read: !fixed ? undefined : left ? "disagrees" : unread ? "not-checked" : "agrees",
      bad: broken ? "A patch install did not complete." : left ? "Patch Manager still reported a missing patch after the install." : "" };
  }
  if (type === "monthly-image" && e.kind === "image-made" && e.made) {
    const m = e.made, fixed = m.ok ? 1 : 0;
    return { at: m.finishedAt, fixed, rolled: 0, broken: !m.ok, sick: m.ok && !m.online, read: !m.ok ? undefined : m.online ? "agrees" : "disagrees",
      bad: !m.ok ? "The image was not made." : !m.online ? "The builder was not online again after the image copy." : "" };
  }
  if (type === "rule-fix" && e.kind === "rule-fix" && e.rules) {
    const p = e.rules, fixed = p.results.filter((r) => r.status === "fixed").length;
    const broken = p.results.some((r) => r.status !== "fixed");
    const failing = p.rows.some((r) => r.picked && r.after === "FAIL");
    return { at: p.finishedAt, fixed, rolled: 0, broken, sick: false, read: !fixed ? undefined : ruleProofOk(p) ? "agrees" : failing ? "disagrees" : "waiting",
      bad: broken ? "A rule fix did not complete." : fixed && failing ? "Prowler still reported a failed rule after the fix." : "" };
  }
  return null;
}

export function earnedRecord(entries: LedgerEntry[], now = new Date()): TypeRecord[] {
  const mine = entries.filter((e) => e.mode === "LAB" && !e.imported);
  return FIX_TYPES.map((info) => {
    const steps: Step[] = [];
    for (const e of mine) {
      // An automatic run that never wrote its proof: a break in the record, and the end of its promotion (Codex P1 on PR 62).
      if (RUNS.includes(e.kind) && !hasResult(e) && e.auto?.type === info.id && now.getTime() - Date.parse(e.at) > AUTO_RUN_LIMIT_MS) {
        const why = "An automatic fix did not finish, so its outcome is unknown.";
        steps.push({ at: e.at, apply: (r) => {
          r.streak = 0; r.streakRuns = 0; r.open = 0; r.lastBreak = { at: e.at, why };
          if (r.promoted) { r.demoted = { at: e.at, who: "Defense Factory, by itself", why }; delete r.promoted; }
        } });
        continue;
      }
      const o = packageOutcome(e, info.id) ?? otherOutcome(e, info.id);
      if (o) {
        steps.push({ at: o.at, apply: (r) => {
          r.runs += 1; r.fixes += o.fixed; r.rollbacks += o.rolled;
          if (o.fixed && o.read === "agrees") r.agreed += 1;
          if (o.fixed && o.read === "disagrees") r.disagreed += 1;
          if (r.promoted && e.auto?.promotionId === r.promoted.entryId) r.promoted.runs += 1;
          if (o.bad) {
            if (o.broken || o.sick) r.failures += 1;
            r.streak = 0; r.streakRuns = 0; r.open = 0;
            r.lastBreak = { at: o.at, why: o.bad };
            if (r.promoted) { r.demoted = { at: o.at, who: "Defense Factory, by itself", why: o.bad }; delete r.promoted; }
          } else if (o.fixed && o.read === "agrees") { r.streak += o.fixed; r.streakRuns += 1; }
          else if (o.fixed && o.read === "waiting") r.open += o.fixed;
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


/** What reads a fix of this type back: the package types are read from the server and confirmed by the scanner (Goal 11); the others by their own source (Goal 32). */
const readText = (r: Pick<TypeRecord, "id" | "reader">): string => (r.id ?? "package").startsWith("package") ? "read back from the server and confirmed by the scanner" : `read back and confirmed by ${r.reader}`;

/** "8 fixes in a row from 2 runs, each read back from the server and confirmed by the scanner." On sample data the record is invented: it says so, and names no scanner. */
export function recordText(r: TypeRecord, sample = false): string {
  if (sample && r.streak) return `${plural(r.streak, "fix")} in a row from ${plural(r.streakRuns, "run")} (sample record, invented: no server was read and no scanner ran).`;
  if (!r.streak) return r.lastBreak ? `0 fixes in a row. ${r.lastBreak.why} The count started again.` : "No fix of this type yet.";
  return `${plural(r.streak, "fix")} in a row from ${plural(r.streakRuns, "run")}, each ${readText(r)}.`;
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
/** A notice recorded from the console (`recordOnly`) never starts a fix by itself, also of a promoted type: the console
 * asks a manager for every fix (M5, gatekeeper on PR #270). Recording a notice must not start work. */
export const startsByItself = (body: { recordOnly?: unknown }): boolean => body.recordOnly !== true;

export function autoPick(groups: FixGroup[], limit: number): { groups: FixGroup[]; why: string } {
  if (!groups.length) return { groups: [], why: "" };
  const wait = (reason: string) => ({ groups: [], why: `Not started by itself: ${reason} This notice waits for Approve.` });
  if (groups.some((g) => g.critical)) return wait("it has a critical fix.");
  if (groups.some((g) => g.restart)) return wait("it has a fix that needs a restart.");
  const servers = new Set(groups.flatMap((g) => g.servers.map((s) => s.name))).size;
  if (servers > limit) return wait(`it touches ${plural(servers, "server")}, and the limit of the promotion is ${limit}.`);
  return { groups, why: "" };
}

/**
 * Goal 32: may a run of a new fix type start by itself? `count`: the servers (weekly-patch), the fixes (rule-fix) or the images (monthly-image) it would touch.
 * Returns why not, or "" when it may start. All or nothing, as for a notice: when one thing is over the limits, the whole run waits for Approve.
 */
export function autoWhy(type: FixType, a: { count: number; critical?: boolean }, limit: number): string {
  const info = FIX_TYPES.find((t) => t.id === type);
  const wait = (reason: string) => `Not started by itself: ${reason} This run waits for Approve.`;
  if (!info || info.never) return wait("this fix type never runs by itself.");
  if (a.critical) return wait("it has a critical rule.");
  if (a.count > limit) return wait(`it touches ${plural(a.count, info.unit)}, and the limit of the promotion is ${limit}.`);
  return "";
}
