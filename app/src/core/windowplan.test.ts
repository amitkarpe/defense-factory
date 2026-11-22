// Goal K, milestone 1 (#567): the window counts (the input is the fixes of a notice) are pure, deterministic and never larger than the ungrouped plan.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PlanRow, ServerRef } from "./restartgroups.ts";
import { compareLine, compareWindow } from "./windowplan.ts";

const S = (name: string, account = "acct-a", region = "r1"): ServerRef => ({ account, region, name });
const R = (id: string, servers: ServerRef[], restart: PlanRow["restart"]): PlanRow => ({ id, servers, restart });

test("no rows: all zero", () => {
  const c = compareWindow([]);
  assert.deepEqual([c.servers, c.ungrouped, c.window], [0, { changes: 0, restarts: 0, possible: 0 }, { changes: 0, restarts: 0, possible: 0 }]);
  assert.equal(compareLine(c), "Ungrouped: 0 changes, 0 restarts. One window: 0 changes, 0 restarts.");
});
test("one server in three restart fixes: three changes and restarts ungrouped, one of each in a window", () => {
  const c = compareWindow([R("a", [S("s1")], "yes"), R("b", [S("s1")], "yes"), R("c", [S("s1")], "yes")]);
  assert.deepEqual(c.ungrouped, { changes: 3, restarts: 3, possible: 0 });
  assert.deepEqual(c.window, { changes: 1, restarts: 1, possible: 0 });
  assert.equal(compareLine(c), "Ungrouped: 3 changes, 3 restarts. One window: 1 change, 1 restart.");
});
test("a fix on two servers is two changes; the window is one change for each server", () => {
  const c = compareWindow([R("a", [S("s1"), S("s2")], "yes"), R("b", [S("s2")], "no")]);
  assert.deepEqual(c.ungrouped, { changes: 3, restarts: 2, possible: 0 });
  assert.deepEqual(c.window, { changes: 2, restarts: 2, possible: 0 });
});
test("a server that one row says needs a restart is one restart; its unknown row is covered", () => {
  const c = compareWindow([R("a", [S("s1")], "yes"), R("b", [S("s1")], "unknown")]);
  assert.deepEqual(c.ungrouped, { changes: 2, restarts: 1, possible: 1 });
  assert.deepEqual(c.window, { changes: 1, restarts: 1, possible: 0 });
});
test("all unknown (the real lab case): possible restarts, never a precise count", () => {
  const c = compareWindow([R("a", [S("s1"), S("s2")], "unknown"), R("b", [S("s1"), S("s2")], "unknown")]);
  assert.deepEqual(c.ungrouped, { changes: 4, restarts: 0, possible: 4 });
  assert.deepEqual(c.window, { changes: 2, restarts: 0, possible: 2 });
  assert.equal(compareLine(c), "Ungrouped: 4 changes, 0 restarts (4 more possible). One window: 2 changes, 0 restarts (2 more possible).");
});
test("the same server name in two accounts or regions is two servers, never merged", () => {
  const c = compareWindow([R("a", [S("s1", "acct-a"), S("s1", "acct-b"), S("s1", "acct-a", "r2")], "yes")]);
  assert.equal(c.servers, 3);
  assert.deepEqual(c.window, { changes: 3, restarts: 3, possible: 0 });
});
test("a row that lists a server twice counts once; a row with no server adds nothing", () => {
  const c = compareWindow([R("a", [S("s1"), S("s1")], "yes"), R("b", [], "yes")]);
  assert.deepEqual(c.ungrouped, { changes: 1, restarts: 1, possible: 0 });
  assert.deepEqual(c.window, { changes: 1, restarts: 1, possible: 0 });
});
test("the same input in any order gives the same answer", () => {
  const rows = [R("a", [S("s1"), S("s2")], "yes"), R("b", [S("s2")], "unknown"), R("c", [S("s3", "acct-b")], "no")];
  assert.deepEqual(compareWindow(rows), compareWindow([...rows].reverse()));
});
test("property: the window is never larger than the ungrouped plan, on 300 pseudo-random inputs", () => {
  let seed = 7;
  const next = (m: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % m);
  const needs: PlanRow["restart"][] = ["yes", "no", "unknown"];
  for (let t = 0; t < 300; t++) {
    const rows = Array.from({ length: next(8) }, (_, i) =>
      R(`r${i}`, Array.from({ length: next(4) }, () => S(`s${next(4)}`, `acct-${next(2)}`, `r${next(2)}`)), needs[next(3)]));
    const c = compareWindow(rows);
    assert.ok(c.window.changes <= c.ungrouped.changes);
    assert.ok(c.window.restarts <= c.ungrouped.restarts);
    assert.ok(c.window.possible <= c.ungrouped.possible);
    assert.ok(c.window.changes === c.servers);
    // A restart is only ever counted once: yes + possible + no-restart servers add up to the servers.
    assert.ok(c.window.restarts + c.window.possible <= c.servers);
  }
});
test("windowplan.ts imports no node: module (the page bundles it)", () => {
  assert.doesNotMatch(readFileSync(new URL("./windowplan.ts", import.meta.url), "utf8"), /from ["']node:/);
});
