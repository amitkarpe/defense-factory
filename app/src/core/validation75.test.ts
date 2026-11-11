// Validation cycle 4 (Issue #75): finding 1 (High) and finding 2 (Medium), the snapshot roll-back of the lab run, on fake data.
// The run: wget on 4 servers in 3 batches (a; b+c; d). b was not healthy after its fix, so d was not touched.
// The package roll-back on b failed (the earlier version is gone); the snapshot took b back to wget 1.21.3-1.amzn2023.0.4.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterRollback, rolledBackResults, scannerPairs, serverCounts, snapshotFallback, summarize, summaryCountOk, undosFor, type Proof, type Undo } from "./ledger.ts";
import { batchLines, type Batch } from "./batches.ts";
import type { TargetResult } from "./run.ts";

const CVE = "CVE-2026-58469";
const OLD = "1.21.3-1.amzn2023.0.4", NEW = "1.21.3-1.amzn2023.0.5";
const server = (l: string) => `defense-factory-lab-${l}`;
const fixed = (l: string, transaction: number): TargetResult => ({ server: server(l), pkg: "wget", fixedVersion: NEW, cves: [CVE], status: "fixed", checks: 1,
  note: `Changed and checked: wget ${NEW}.`, change: { transaction, packages: [{ name: "wget", from: OLD, to: NEW }] } });
const untouched: TargetResult = { server: server("d"), pkg: "wget", fixedVersion: NEW, cves: [CVE], status: "not-started", checks: 0, note: "Not started, because an earlier batch was not healthy." };
const batches: Batch[] = [
  { servers: [server("a")], state: "healthy", note: "Each server answered, and no service failed after the fix." },
  { servers: [server("b"), server("c")], state: "unhealthy", note: `${server("b")}: A service failed after the fix: df-planted-fault.service.`, sick: [server("b")] },
  { servers: [server("d")], state: "not-started", note: "Not started." },
];

/** The proof as the bridge wrote it at the end of the run, before any roll-back. */
function atRunEnd(): Proof {
  const results = [fixed("a", 11), fixed("b", 12), fixed("c", 13), untouched];
  const sum = summarize(results);
  return {
    plan: { createdAt: "2026-11-11T10:55:00Z", files: ["loop-gone-notice.csv"], targets: results, digest: "d".repeat(64) },
    results, finishedAt: "2026-11-11T11:02:00Z", openItems: sum.open, mode: "LAB", batches,
    undo: undosFor(results, [server("b")], [server("a"), server("b"), server("c")]), snapshots: [server("a"), server("b"), server("c")],
    scanner: { state: "agrees", at: "2026-11-11T11:05:00Z", seconds: 180, note: "The scanner agrees, 3 min after the fix. Amazon Inspector no longer reports this CVE on the fixed servers." },
    summary: "Three servers were fixed and checked again. One server remains open, because the run stopped after a health check.",
  };
}

/** The bridge's steps: the package roll-back fails, the snapshot is offered, then the snapshot roll-back is done. */
function afterSnapshot(): Proof {
  let p = atRunEnd();
  const settle = (u: Undo, state: Undo["state"], note: string) => {
    const undo = (p.undo ?? []).map((x) => (x.server === u.server && x.how === u.how && x.transaction === u.transaction ? { ...x, state, note } : x));
    p = afterRollback({ ...p, undo });
    const more = snapshotFallback(p.results, p.undo ?? [], p.snapshots ?? []);
    if (more.length) p = { ...p, undo: [...(p.undo ?? []), ...more] };
  };
  const pkgUndo = p.undo!.find((u) => !u.how)!;
  settle(pkgUndo, "failed", "The roll-back did not complete: the server cannot get the earlier version any more. It was not tried again.");
  const snap = p.undo!.find((u) => u.how === "snapshot" && u.state === "offered");
  assert.ok(snap, "the snapshot is offered after the package roll-back failed");
  settle(snap!, "done", `The server went back to the snapshot taken before the fix, and restarted once. Checked: wget is ${OLD} again.`);
  return p;
}

test("#75/1: after the snapshot roll-back, b is under Still open with its CVE; 2 of 4 fixed; 2 open", () => {
  const p = afterSnapshot();
  const sum = summarize(p.results);
  assert.deepEqual([sum.fixed, sum.total], [2, 4]);
  assert.equal(p.results.find((r) => r.server === server("b"))!.status, "rolled-back");
  assert.equal(p.openItems.length, 2);
  const b = p.openItems.find((o) => o.startsWith(`${server("b")}:`));
  assert.ok(b, `b is open: ${p.openItems.join(" | ")}`);
  assert.match(b!, new RegExp(`Rolled back: ${CVE} is open again`));
  assert.ok(p.openItems.some((o) => o.startsWith(`${server("d")}:`)), "d stays open");
  // The cycle-4 bug: the stored list was written at the end of the run and only had d.
  assert.deepEqual(atRunEnd().openItems.map((o) => o.split(":")[0]), [server("d")]);
});

test("#75/1: the summary from before the roll-back is removed; a new one with the old numbers would be refused", () => {
  const p = afterSnapshot();
  assert.equal(p.summary, undefined, "the AI summary of the run end said three servers were fixed");
  // The cycle-4 summary, word for word in its numbers: 3 fixed and 1 open. After the roll-back it is 2 and 2.
  const counts = serverCounts(p);
  assert.deepEqual(counts, { open: 2, fixed: 2 });
  assert.equal(summaryCountOk("Three servers were fixed. One server remains open.", p.openItems.length, counts), false);
  assert.equal(summaryCountOk("Three servers were fixed and checked again.", p.openItems.length, counts), false);
  assert.equal(summaryCountOk("Two servers were fixed. Two servers remain open: b was rolled back and d was not touched.", p.openItems.length, counts), true);
  assert.equal(summaryCountOk("Two servers were fixed. One server was not fixed, and two items remain open.", p.openItems.length, counts), true);
  // A count of another clause is not the fixed count.
  assert.equal(summaryCountOk("The fix ran on four servers; two were fixed.", p.openItems.length, counts), true);
  // With no server counts given (as before), a server count is not checked.
  assert.equal(summaryCountOk("Three servers were fixed.", 2), true);
});

test("#75/1: the scanner's second check leaves out the rolled-back server", () => {
  const p = afterSnapshot();
  assert.equal(p.scanner!.state, "agrees");
  assert.match(p.scanner!.note, new RegExp(`Rolled back after this check, so not part of it: ${server("b")}\\.$`));
  // While the scanner still waits, it looks only for the servers that stay fixed.
  assert.deepEqual([...scannerPairs(p.results)].sort(), [`${server("a")}|${CVE}`, `${server("c")}|${CVE}`]);
  // Every server rolled back while it waits: nothing is left to confirm.
  const all = atRunEnd();
  const waiting: Proof = { ...all, scanner: { state: "waiting", at: all.finishedAt, note: "…" },
    undo: ["a", "b", "c"].map((l): Undo => ({ server: server(l), pkg: "wget", transaction: 0, packages: [{ name: "wget", from: OLD, to: NEW }], how: "snapshot", state: "done", note: "" })) };
  assert.equal(afterRollback(waiting).scanner!.state, "not-checked");
  // A second roll-back adds its server to the same sentence, not a second sentence.
  const c: Undo = { server: server("c"), pkg: "wget", transaction: 0, packages: [{ name: "wget", from: OLD, to: NEW }], how: "snapshot", state: "done", note: "" };
  const twice = afterRollback({ ...p, undo: [...(p.undo ?? []), c] });
  assert.equal(twice.scanner!.note.match(/Rolled back after this check/g)!.length, 1);
  assert.match(twice.scanner!.note, new RegExp(`not part of it: ${server("b")}, ${server("c")}\\.$`));
});

test("#75/1: the batch b+c names only b as not healthy; c passed its health check", () => {
  const lines = batchLines(batches[1]);
  assert.deepEqual(lines.map((l) => [l.servers, l.state]), [[[server("b")], "unhealthy"], [[server("c")], "healthy"]]);
  assert.equal(lines[1].label, "✅ Fixed, healthy");
  assert.deepEqual(batchLines(batches[0]).map((l) => l.state), ["healthy"]);
  assert.deepEqual(batchLines({ servers: ["x", "y"], state: "unhealthy", note: "", sick: ["x", "y"] }).map((l) => l.servers), [["x", "y"]]);
});

test("#75/2: a copy from before the roll-back's results, with the roll-back done, is shown as it is now", () => {
  // The Security screen held a proof whose undo said "went back to the snapshot" while its rows still said "changed and checked".
  const stale = { ...atRunEnd(), undo: afterSnapshot().undo };
  const shown = afterRollback(stale);
  assert.deepEqual([summarize(shown.results).fixed, summarize(shown.results).total], [2, 4]);
  assert.equal(shown.results.find((r) => r.server === server("b"))!.status, "rolled-back");
  assert.deepEqual(shown.openItems, afterSnapshot().openItems);
});

test("#75: afterRollback changes nothing twice, and nothing on a proof with no roll-back", () => {
  const p = afterSnapshot();
  assert.equal(afterRollback(p), p);
  const end = atRunEnd();
  assert.equal(afterRollback(end), end);
  // A proof with no roll-back keeps its stored list, also lines this code would not make (an older proof).
  const old = { ...end, openItems: ["lodash skipped on purpose (older proof)."] };
  assert.equal(afterRollback(old), old);
  // A package roll-back marks only its own package.
  const two = [fixed("a", 1), { ...fixed("a", 2), pkg: "curl" }];
  const back = rolledBackResults(two, [{ server: server("a"), pkg: "curl", transaction: 2, packages: [{ name: "curl", from: "8.1", to: "8.2" }], state: "done", note: "" }]);
  assert.deepEqual(back.map((r) => r.status), ["fixed", "rolled-back"]);
  assert.match(back[1].note, /Then rolled back to 8\.1\.$/);
});
