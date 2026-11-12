// Fleet settings (Goal 33, Issue #171): the batch size is the newest "fleet-setting" line, and a fix is cut into batches of that size.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCH_SIZE, batchesOf, batchPlanText } from "./batches.ts";
import { batchSizeProblem, batchSizeText, DEFAULT_FLEET, fleetSettings, restartGate, sgtHour, WINDOW_CLOSED, windowDecision, windowOpen, windowProblem, windowText } from "./fleet.ts";
import type { LedgerEntry } from "./ledger.ts";

const line = (id: string, batchSize: number, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, at: "2026-11-12T00:00:00Z", kind: "fleet-setting", mode: "LAB", who: "Sample Manager", what: "Batch size", outcome: "", fleet: { batchSize }, ...extra });

test("with no line the batch size is the default (Goal 17: two)", () => {
  assert.equal(DEFAULT_FLEET.batchSize, BATCH_SIZE);
  assert.deepEqual(fleetSettings([], "LAB"), { batchSize: 2, window: null });
});

test("the newest line of this mode is the setting; an imported line, another mode or a wrong size is not", () => {
  const newestFirst = [line("c", 4, { imported: "2026-11-12T01:00:00Z" }), line("b", 9), line("s", 3, { mode: "MOCK" }), line("a", 3), line("old", 1)];
  assert.equal(fleetSettings(newestFirst, "LAB").batchSize, 3);
  assert.equal(fleetSettings(newestFirst, "MOCK").batchSize, 3);
  assert.equal(fleetSettings([line("x", 0), line("y", 2.5)], "LAB").batchSize, 2);
});

test("the batch size must be 1, 2, 3 or 4", () => {
  for (const ok of [1, 2, 3, 4]) assert.equal(batchSizeProblem(ok), "");
  for (const bad of [0, 5, -1, 2.5, "2", null, undefined, NaN]) assert.match(batchSizeProblem(bad), /must be 1, 2, 3, 4/);
});

test("a fleet of 8 in batches: the first server alone, then the batch size at a time", () => {
  const eight = ["a", "b", "c", "d", "e", "f", "g", "h"];
  assert.deepEqual(batchesOf(eight, 1).map((b) => b.length), [1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(batchesOf(eight, 2).map((b) => b.length), [1, 2, 2, 2, 1]);
  assert.deepEqual(batchesOf(eight, 3).map((b) => b.length), [1, 3, 3, 1]);
  assert.deepEqual(batchesOf(eight, 4).map((b) => b.length), [1, 4, 3]);
  assert.match(batchPlanText(8, 4), /8 servers in 3 batches: the first server alone, then 4 servers, then 3 servers/);
});

test("the log line says what changed", () => {
  assert.match(batchSizeText(4, 2), /Batch size 4 \(was 2\).*first server alone, then 4 servers at a time/);
  assert.match(batchSizeText(1, 2), /then one server at a time/);
});

const wline = (id: string, window: unknown, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, at: "2026-11-12T00:00:00Z", kind: "fleet-setting", mode: "LAB", who: "Sample Manager", what: "Restart window", outcome: "", fleet: { window } as LedgerEntry["fleet"], ...extra });

test("Goal 33 M3: the window and the batch size are separate settings; the newest line of each counts, and null clears the window", () => {
  const newestFirst = [line("s2", 3), wline("w2", null), wline("w1", { start: 2, end: 5 }), line("s1", 1)];
  assert.deepEqual(fleetSettings(newestFirst, "LAB"), { batchSize: 3, window: null }); // the newest window line cleared it
  assert.deepEqual(fleetSettings([line("s", 4), wline("w", { start: 22, end: 4 })], "LAB"), { batchSize: 4, window: { start: 22, end: 4 } });
  // A wrong window, an imported line and another mode are skipped; the one before counts.
  const odd = [wline("a", { start: 3, end: 3 }), wline("b", { start: 25, end: 4 }), wline("c", { start: 1, end: 2 }, { imported: "2026-11-12T01:00:00Z" }), wline("d", { start: 1, end: 2 }, { mode: "MOCK" }), wline("e", { start: 6, end: 9 })];
  assert.deepEqual(fleetSettings(odd, "LAB").window, { start: 6, end: 9 });
});

test("Goal 33 M3: the window is in Singapore time (UTC+8) and may cross midnight", () => {
  const at = (utc: string) => new Date(`2026-11-12T${utc}:00Z`);
  assert.equal(sgtHour(at("18:30")), 2);
  assert.equal(sgtHour(at("16:00")), 0);
  const day = { start: 2, end: 5 }; // 02:00 to 05:00 SGT = 18:00 to 21:00 UTC the day before
  assert.equal(windowOpen(day, at("18:00")), true);
  assert.equal(windowOpen(day, at("20:59")), true);
  assert.equal(windowOpen(day, at("21:00")), false); // the end hour is not inside
  assert.equal(windowOpen(day, at("17:59")), false);
  const night = { start: 22, end: 4 }; // 22:00 to 04:00 SGT
  assert.equal(windowOpen(night, at("14:00")), true); // 22:00 SGT
  assert.equal(windowOpen(night, at("19:59")), true); // 03:59 SGT
  assert.equal(windowOpen(night, at("20:00")), false); // 04:00 SGT
  assert.equal(windowOpen(night, at("03:00")), false); // 11:00 SGT
  assert.equal(windowOpen(null, at("03:00")), true);
});

test("Goal 33 M3: only a fix that restarts a server waits for the window, and the refusal says when it opens", () => {
  const closed = new Date("2026-11-12T03:00:00Z"); // 11:00 SGT
  const w = { start: 2, end: 5 };
  assert.equal(restartGate(w, false, closed), ""); // no restart: never waits
  assert.equal(restartGate(null, true, closed), ""); // no window: as before
  assert.equal(restartGate(w, true, new Date("2026-11-12T19:00:00Z")), ""); // 03:00 SGT: open
  const why = restartGate(w, true, closed);
  assert.ok(why.startsWith(WINDOW_CLOSED));
  assert.match(why, /02:00 to 05:00 Singapore time; it opens at 02:00\. A manager can start it now with a reason\./);
  assert.equal(windowText(null), "no window: a restart may start at any time");
});

test("Goal 33 M3: a window is two different hours 0 to 23, or null", () => {
  assert.equal(windowProblem(null), "");
  assert.equal(windowProblem({ start: 22, end: 4 }), "");
  for (const bad of [{ start: 3, end: 3 }, { start: -1, end: 4 }, { start: 24, end: 4 }, { start: 1.5, end: 4 }, { start: "2", end: 4 }, { start: 2 }, "2-5", 5, []]) assert.notEqual(windowProblem(bad), "", JSON.stringify(bad));
});

const windowLine = (w: { start: number; end: number }): LedgerEntry => line("w1", 0, { what: "Restart window", fleet: { window: w } });

test("Goal 33 M3 (Codex on PR 197): a log that cannot be read refuses a restart, and a fix with no restart still goes", () => {
  const broken = () => { throw new Error("EACCES"); };
  const now = new Date("2026-11-12T03:00:00Z");
  const d = windowDecision(broken, true, now, "urgent", true);
  assert.equal(d.kind, "refuse"); // even with a reason and the right to override: nothing says what the window is
  assert.match((d as { text: string }).text, /cannot be read/);
  assert.equal(windowDecision(broken, false, now, "", false).kind, "ok");
  assert.equal(windowDecision(() => [], true, now, "", false).kind, "ok"); // an empty log is "no window", as before
});

test("Goal 33 M3 (Codex on PR 197): the window is read again at the start; one that closed during the waits refuses, and an override is named", () => {
  const entries = [windowLine({ start: 2, end: 5 })];
  const read = () => entries;
  const open = new Date("2026-11-12T19:00:00Z"); // 03:00 SGT
  const closed = new Date("2026-11-12T21:00:00Z"); // 05:00 SGT: the end hour is outside
  assert.equal(windowDecision(read, true, open, "", false).kind, "ok"); // first question
  assert.equal(windowDecision(read, true, closed, "", false).kind, "refuse"); // second question, later: refused
  const late = windowDecision(read, true, closed, "disk full", false);
  assert.equal(late.kind, "refuse");
  assert.equal((late as { status: number }).status, 403); // not a manager
  const mgr = windowDecision(read, true, closed, "disk full", true);
  assert.equal(mgr.kind, "override");
  assert.deepEqual((mgr as { window: unknown }).window, { start: 2, end: 5 });
});
