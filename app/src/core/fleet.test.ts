// Safety rule (docs/TESTING.md): Approval gate: a restart needs the window; an unreadable log refuses (fail closed).
// Cut down from the full file on main: only the cases that no browser step or other test reaches.
// Fleet settings (Goal 33, Issue #171): the batch size is the newest "fleet-setting" line, and a fix is cut into batches of that size.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCH_SIZE, batchesOf, batchPlanText } from "./batches.ts";
import { batchSizeProblem, batchSizeText, DEFAULT_FLEET, fleetSettings, restartGate, sgtHour, WINDOW_CLOSED, windowDecision, windowOpen, windowProblem, windowText } from "./fleet.ts";
import type { LedgerEntry } from "./ledger.ts";

const line = (id: string, batchSize: number, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, at: "2026-11-12T00:00:00Z", kind: "fleet-setting", mode: "LAB", who: "Sample Manager", what: "Batch size", outcome: "", fleet: { batchSize }, ...extra });

const wline = (id: string, window: unknown, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, at: "2026-11-12T00:00:00Z", kind: "fleet-setting", mode: "LAB", who: "Sample Manager", what: "Restart window", outcome: "", fleet: { window } as LedgerEntry["fleet"], ...extra });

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
