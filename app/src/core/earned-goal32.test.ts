// Safety rule (docs/TESTING.md): The asker never approves. Here: a fix type runs with no Approve only after a clean record that a person promoted; a bad run ends it.
// Goal 32 (Issue #170): weekly patches, the monthly image and rule fixes are fix types with a record, and can be promoted and stopped.
// Every name and time is invented. No network, no AWS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoWhy, cleanInstall, earnedRecord, openAutoRuns, promoteProblem, recordText, FIX_TYPES, type FixType } from "./earned.ts";
import type { LedgerEntry } from "./ledger.ts";

const base = { mode: "LAB", who: "Sample Ops One (Ops engineer)", what: "", outcome: "" } as const;
let n = 0;
const state = (server: string, missing = 0, failed = 0, at?: string) => ({ server, operation: "Install", ...(at ? { at } : {}), missing, security: 0, installed: 4, restartPending: 0, failed });

/** A weekly install of `servers` servers. `after`: what Patch Manager shows afterwards for the first server. */
function patched(at: string, servers: number, opt: { restart?: boolean; fail?: boolean; left?: number; auto?: LedgerEntry["auto"] } = {}): LedgerEntry {
  const results = Array.from({ length: servers }, (_, i) => ({ server: `lab-${i}`, status: opt.fail && i === 0 ? "failed" : "installed", note: "" }));
  const after = results.map((r, i) => state(r.server, i === 0 ? (opt.left ?? 0) : 0, 0, at));
  return { ...base, id: `p-${++n}`, at, kind: "patched", ...(opt.auto ? { auto: opt.auto } : {}), patch: { before: [], after, results, restart: !!opt.restart, patches: 3, startedAt: at, finishedAt: at, approver: "x", approval: "HUMAN", doer: "", reviewer: "" } } as unknown as LedgerEntry;
}
const made = (at: string, ok: boolean, online = true): LedgerEntry => ({ ...base, id: `i-${++n}`, at, kind: "image-made", made: { image: "defense-factory-image-20261101-010000", ok, online, finishedAt: at } }) as LedgerEntry;
function ruled(at: string, fixes: string[], after: "PASS" | "FAIL" | "gone" = "PASS"): LedgerEntry {
  const results = fixes.map((f) => ({ fix: f, resource: "lab-a", status: "fixed", note: "" }));
  const rows = fixes.map((f) => ({ rule: f, title: f, severity: "high", resource: "lab-a", before: "FAIL", after, picked: true }));
  return { ...base, id: `r-${++n}`, at, kind: "rule-fix", rules: { results, rows, startedAt: at, finishedAt: at, approver: "x", approval: "HUMAN", doer: "", reviewer: "" } } as unknown as LedgerEntry;
}
const line = (kind: "promoted" | "demoted", type: FixType, at: string, limit = 2): LedgerEntry => ({ ...base, id: `${kind}-${type}-${at}`, at, kind, who: "Sample Manager (Manager)", earned: { type, limit } }) as LedgerEntry;
const rec = (log: LedgerEntry[], type: FixType) => earnedRecord(log).find((t) => t.id === type)!;

test("the three new types exist and none is barred from promotion", () => {
  for (const id of ["weekly-patch", "monthly-image", "rule-fix"] as const) {
    const info = FIX_TYPES.find((t) => t.id === id)!;
    assert.ok(info && info.never === "" && info.terms && info.unit && info.when && info.reader, id);
    assert.equal(rec([], id).clean, false);
    assert.equal(recordText(rec([], id)), "No fix of this type yet.");
  }
});

test("weekly-patch: 5 servers read back clean from 2 installs make the record clean; a restart install is not of this type", () => {
  const log = [patched("2026-11-02T01:00:00Z", 3), patched("2026-11-09T01:00:00Z", 2)];
  const r = rec(log, "weekly-patch");
  assert.deepEqual([r.streak, r.streakRuns, r.clean], [5, 2, true]);
  assert.equal(recordText(r), "5 fixes in a row from 2 runs, each read back and confirmed by Patch Manager.");
  assert.equal(promoteProblem(r), "");
  const withRestart = rec([...log, patched("2026-11-10T01:00:00Z", 4, { restart: true, fail: true })], "weekly-patch");
  assert.equal(withRestart.streak, 5, "an install with a restart waits for Approve and is not held against this type");
  // The package types do not see a patch line.
  assert.equal(rec(log, "package").runs, 0);
});

test("weekly-patch: a failed install, or a patch that Patch Manager still lists as missing, sets the count back to 0", () => {
  const good = [patched("2026-11-02T01:00:00Z", 3), patched("2026-11-09T01:00:00Z", 2)];
  const failed = rec([...good, patched("2026-11-10T01:00:00Z", 2, { fail: true })], "weekly-patch");
  assert.deepEqual([failed.streak, failed.failures, failed.clean], [0, 1, false]);
  assert.match(failed.lastBreak!.why, /did not complete/);
  const left = rec([...good, patched("2026-11-10T01:00:00Z", 2, { left: 1 })], "weekly-patch");
  assert.deepEqual([left.streak, left.disagreed, left.clean], [0, 1, false]);
  assert.match(left.lastBreak!.why, /still reported a missing patch/);
});

test("monthly-image: an image that is available and a builder that is online again count; an image that was not made does not", () => {
  const log = [made("2026-08-01T01:00:00Z", true), made("2026-09-01T01:00:00Z", true), made("2026-10-01T01:00:00Z", true), made("2026-11-01T01:00:00Z", true), made("2026-12-01T01:00:00Z", true)];
  const clean = rec(log, "monthly-image"); // the same rule as every type: 5 fixes in a row from at least 2 runs, so 5 months
  assert.deepEqual([clean.streak, clean.streakRuns, clean.clean], [5, 5, true]);
  assert.equal(rec(log.slice(0, 4), "monthly-image").clean, false);
  assert.equal(promoteProblem(clean), "");
  const notMade = rec([...log, made("2026-12-02T01:00:00Z", false)], "monthly-image");
  assert.deepEqual([notMade.streak, notMade.failures], [0, 1]);
  const offline = rec([...log, made("2026-12-02T01:00:00Z", true, false)], "monthly-image");
  assert.deepEqual([offline.streak, offline.failures, offline.disagreed], [0, 1, 1]);
  // An image line from before Goal 32 has no result: it is not counted.
  assert.equal(rec([{ ...base, id: "old", at: "2026-01-01T00:00:00Z", kind: "image-made" } as LedgerEntry], "monthly-image").runs, 0);
});

test("rule-fix: only a fix that Prowler sees pass counts; a failing finding breaks the record; a finding not seen again waits", () => {
  const log = [ruled("2026-11-02T01:00:00Z", ["a", "b", "c"]), ruled("2026-11-09T01:00:00Z", ["a", "b"])];
  assert.equal(rec(log, "rule-fix").clean, true);
  assert.equal(recordText(rec(log, "rule-fix")), "5 fixes in a row from 2 runs, each read back and confirmed by Prowler.");
  const still = rec([...log, ruled("2026-11-10T01:00:00Z", ["a"], "FAIL")], "rule-fix");
  assert.deepEqual([still.streak, still.disagreed], [0, 1]);
  const gone = rec([ruled("2026-11-10T01:00:00Z", ["a", "b"], "gone")], "rule-fix");
  assert.deepEqual([gone.streak, gone.open], [0, 2]);
});

test("promote and stop work for a new type; a bad run ends the promotion at once, with the break in the record", () => {
  const good = [patched("2026-11-02T01:00:00Z", 3), patched("2026-11-09T01:00:00Z", 2)];
  const promoted = rec([...good, line("promoted", "weekly-patch", "2026-11-09T02:00:00Z")], "weekly-patch");
  assert.deepEqual([promoted.promoted?.limit, promoted.promoted?.runs], [2, 0]);
  assert.match(promoteProblem(promoted), /promoted already/);
  const stopped = rec([...good, line("promoted", "weekly-patch", "2026-11-09T02:00:00Z"), line("demoted", "weekly-patch", "2026-11-09T03:00:00Z")], "weekly-patch");
  assert.equal(stopped.promoted, undefined);
  // A run that started with no Approve counts for the promotion; a bad one ends it.
  const auto = { type: "weekly-patch" as const, promotionId: "promoted-weekly-patch-2026-11-09T02:00:00Z", promotedBy: "Sample Manager", promotedAt: "2026-11-09T02:00:00Z" };
  const ran = rec([...good, line("promoted", "weekly-patch", "2026-11-09T02:00:00Z"), patched("2026-11-16T01:00:00Z", 1, { auto })], "weekly-patch");
  assert.equal(ran.promoted?.runs, 1);
  const broke = rec([...good, line("promoted", "weekly-patch", "2026-11-09T02:00:00Z"), patched("2026-11-16T01:00:00Z", 1, { auto, fail: true })], "weekly-patch");
  assert.equal(broke.promoted, undefined);
  assert.equal(broke.demoted?.who, "Defense Factory, by itself");
  // The other types are not touched by it.
  assert.equal(rec([...good, line("promoted", "weekly-patch", "2026-11-09T02:00:00Z")], "rule-fix").promoted, undefined);
});

test("an automatic run of a new type with no result is open for 3 hours, then it is a break and ends the promotion", () => {
  const auto = { type: "rule-fix" as const, promotionId: "p", promotedBy: "M", promotedAt: "2026-11-09T02:00:00Z" };
  const open = { ...base, id: "open-1", at: "2026-11-16T01:00:00Z", kind: "rule-fix", auto } as LedgerEntry;
  assert.equal(openAutoRuns([open], new Date("2026-11-16T02:00:00Z")).length, 1);
  assert.equal(openAutoRuns([open], new Date("2026-11-16T05:00:00Z")).length, 0);
  const log = [line("promoted", "rule-fix", "2026-11-09T02:00:00Z"), open];
  // The log is read at a fixed instant, as the two checks above are: a record read at the wall clock would go stale
  // once 3 hours passed after the run, and this check would fail for no reason on a later day.
  const stays = earnedRecord(log, new Date("2026-11-16T02:00:00Z")).find((t) => t.id === "rule-fix")!;
  assert.ok(stays.promoted, "while it is open the promotion stays");
  const late = earnedRecord(log, new Date("2026-11-16T05:00:00Z")).find((t) => t.id === "rule-fix")!;
  assert.equal(late.promoted, undefined);
  assert.match(late.demoted!.why, /did not finish/);
});

test("autoWhy: over the limit or a critical rule waits for Approve, with the reason; inside the limits it may start", () => {
  assert.equal(autoWhy("weekly-patch", { count: 2 }, 2), "");
  assert.match(autoWhy("weekly-patch", { count: 3 }, 2), /touches 3 servers, and the limit of the promotion is 2\. This run waits for Approve/);
  assert.match(autoWhy("rule-fix", { count: 1, critical: true }, 5), /critical rule/);
  assert.match(autoWhy("rule-fix", { count: 4 }, 2), /4 fixes/);
  assert.match(autoWhy("monthly-image", { count: 2 }, 1), /2 images/);
  assert.match(autoWhy("package-restart", { count: 1 }, 5), /never runs by itself/);
});

test("Codex P1 on PR 179: only an install with no problem on every server, read back clean by Patch Manager, starts the next step", () => {
  const startedAt = "2026-11-16T01:00:00Z", at = "2026-11-16T01:05:00Z";
  const ok = (server: string) => ({ server, status: "installed", note: "" });
  const read = (server: string, over: Record<string, unknown> = {}) => ({ ...state(server), at, ...over });
  const proof = (results: { server: string; status: string; note: string }[], after: ReturnType<typeof read>[]) => ({ results, after, startedAt, finishedAt: "2026-11-16T01:10:00Z" }) as Parameters<typeof cleanInstall>[0];
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b")])), true);
  assert.equal(cleanInstall(proof([ok("a"), { server: "b", status: "failed", note: "" }], [read("a"), read("b")])), false);
  assert.equal(cleanInstall(proof([ok("a"), { server: "b", status: "unknown", note: "" }], [read("a"), read("b")])), false);
  assert.equal(cleanInstall(proof([], [])), false);
  // The case Codex found: every command succeeded and the builder is clean, but another server still has a patch missing or failed.
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { missing: 2 })])), false);
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { failed: 1 })])), false);
  // A failed read-back: no state for a server, a state of a scan, or an old state from before this install.
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a")])), false);
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { operation: "Scan" })])), false);
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { at: "2026-11-15T01:00:00Z" })])), false);
  // Codex P1 on 54f7b6f: an Install that ended 59.5 seconds BEFORE this run started is not this run's proof; one that ended at the start or later is.
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { at: "2026-11-16T00:59:00.500Z" })])), false);
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { at: "2026-11-16T00:59:59.999Z" })])), false);
  assert.equal(cleanInstall(proof([ok("a"), ok("b")], [read("a"), read("b", { at: startedAt })])), true);
});

test("Codex P1 on PR 179: a rule fix whose recheck does not list the rule is not proven: its run stays open to the 3-hour limit, then it is a break", () => {
  const auto = { type: "rule-fix" as const, promotionId: "promoted-rule-fix-2026-11-09T02:00:00Z", promotedBy: "M", promotedAt: "2026-11-09T02:00:00Z" };
  const waiting = { ...ruled("2026-11-16T01:00:00Z", ["r1"], "gone"), auto } as LedgerEntry;
  const young = new Date("2026-11-16T02:00:00Z"), old = new Date("2026-11-16T05:00:00Z");
  assert.equal(openAutoRuns([waiting], young).length, 1, "unproven: still open");
  const log = [line("promoted", "rule-fix", "2026-11-09T02:00:00Z"), waiting];
  assert.ok(earnedRecord(log, young).find((t) => t.id === "rule-fix")!.promoted, "the promotion stays while it is open");
  const late = earnedRecord(log, old).find((t) => t.id === "rule-fix")!;
  assert.equal(late.promoted, undefined);
  assert.match(late.demoted!.why, /did not finish/);
  // A proven pass, and a clear failure, are finished at once.
  assert.equal(openAutoRuns([{ ...ruled("2026-11-16T01:00:00Z", ["r1"], "PASS"), auto } as LedgerEntry], young).length, 0);
  assert.equal(openAutoRuns([{ ...ruled("2026-11-16T01:00:00Z", ["r1"], "FAIL"), auto } as LedgerEntry], young).length, 0);
});

test("Issue #185: a weekly install with no read-back of its own run does not count as a confirmed fix", () => {
  const log = (at: string, over: (e: LedgerEntry) => void) => { const e = patched(at, 1); over(e); return e; };
  const agrees = (e: LedgerEntry) => rec([e], "weekly-patch");
  const fresh = agrees(patched("2026-11-09T01:00:00Z", 1));
  assert.equal(fresh.agreed, 1);
  assert.equal(fresh.streak, 1);
  for (const [name, over] of [
    ["an old Install state", (e: LedgerEntry) => { e.patch!.after[0].at = "2026-01-01T00:00:00Z"; }],
    ["a Scan state", (e: LedgerEntry) => { e.patch!.after[0].operation = "Scan"; }],
    ["no state at all", (e: LedgerEntry) => { e.patch!.after = []; }],
    ["a state from the future", (e: LedgerEntry) => { e.patch!.after[0].at = "2027-01-01T00:00:00Z"; }],
  ] as const) {
    const r = agrees(log("2026-11-09T01:00:00Z", over));
    assert.equal(r.agreed, 0, name);
    assert.equal(r.streak, 0, name);
    assert.equal(r.fixes, 1, name); // the install happened; it is just not confirmed
    assert.equal(r.failures, 0, name);
  }
  // A fresh read-back that still lists a missing patch is a disagreement; an old one that does is only "not checked".
  assert.equal(agrees(log("2026-11-09T01:00:00Z", (e) => { e.patch!.after[0].missing = 2; })).disagreed, 1);
  assert.equal(agrees(log("2026-11-09T01:00:00Z", (e) => { e.patch!.after[0].missing = 2; e.patch!.after[0].at = "2026-01-01T00:00:00Z"; })).disagreed, 0);
});

test("Issue #185: the read-back may not end after the run (future state) either: the install-to-image gate says no", () => {
  const run = { startedAt: "2026-11-16T01:00:00Z", finishedAt: "2026-11-16T01:10:00Z" };
  const one = (at: string) => ({ results: [{ server: "a", status: "installed", note: "" }], after: [state("a", 0, 0, at)], ...run }) as unknown as Parameters<typeof cleanInstall>[0];
  assert.equal(cleanInstall(one("2026-11-16T01:05:00Z")), true);
  assert.equal(cleanInstall(one("2026-11-16T01:10:59Z")), true); // inside the clock skew allowed
  assert.equal(cleanInstall(one("2026-11-16T01:12:00Z")), false);
  assert.equal(cleanInstall(one("2027-01-01T00:00:00Z")), false);
});
