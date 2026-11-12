// Fleet settings (Goal 33, Issue #171): the batch size is the newest "fleet-setting" line, and a fix is cut into batches of that size.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BATCH_SIZE, batchesOf, batchPlanText } from "./batches.ts";
import { batchSizeProblem, batchSizeText, DEFAULT_FLEET, fleetSettings } from "./fleet.ts";
import type { LedgerEntry } from "./ledger.ts";

const line = (id: string, batchSize: number, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ id, at: "2026-11-12T00:00:00Z", kind: "fleet-setting", mode: "LAB", who: "Sample Manager", what: "Batch size", outcome: "", fleet: { batchSize }, ...extra });

test("with no line the batch size is the default (Goal 17: two)", () => {
  assert.equal(DEFAULT_FLEET.batchSize, BATCH_SIZE);
  assert.deepEqual(fleetSettings([], "LAB"), { batchSize: 2 });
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
