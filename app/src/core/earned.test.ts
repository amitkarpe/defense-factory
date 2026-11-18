// Safety rule (docs/TESTING.md): The asker never approves. Here: promotion rules: never critical, never a restart; a bad run resets the record.
// Earned automation (Goal 11): the record of a fix type, the promotion, and what may start with no Approve.
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoPick, earnedRecord, promoteProblem, recordText, startsByItself, CLEAN_FIXES } from "./earned.ts";
import type { LedgerEntry } from "./ledger.ts";
import type { FixGroup } from "./match.ts";

const base = { mode: "LAB", who: "Sample Ops One (Ops engineer)", what: "", outcome: "" } as const;
let n = 0;
/** One finished fix run: `fixed` results that worked, then the results in `rest`. */
function run(at: string, fixed: number, scanner: "agrees" | "waiting" | "disagrees" | "not-checked", rest: { status: string; restart?: boolean }[] = [], extra: Partial<LedgerEntry> = {}): LedgerEntry {
  const results = [...Array.from({ length: fixed }, (_, i) => ({ server: `lab-${i}`, pkg: "curl", status: "fixed" })), ...rest.map((r, i) => ({ server: `lab-x${i}`, pkg: "sudo", ...r }))];
  return { ...base, id: `run-${++n}`, at, kind: "approved", proof: { plan: {}, results, finishedAt: at, openItems: [], scanner: { state: scanner, at, note: "" } }, ...extra } as unknown as LedgerEntry;
}
const line = (kind: "promoted" | "demoted", at: string, extra: Partial<LedgerEntry> = {}): LedgerEntry =>
  ({ ...base, id: `${kind}-${at}`, at, kind, who: "Sample Manager (Manager)", earned: { type: "package", limit: 2 }, ...extra }) as LedgerEntry;
const pkg = (log: LedgerEntry[]) => earnedRecord(log).find((t) => t.id === "package")!;

test("a record is clean after 5 fixes in a row from 2 runs, each confirmed by the scanner", () => {
  assert.equal(recordText(pkg([])), "No fix of this type yet.");
  // 6 fixes in one run are not enough: they must come from at least 2 runs.
  const one = pkg([run("2026-11-11T01:00:00Z", 6, "agrees")]);
  assert.equal(one.streak, 6);
  assert.equal(one.clean, false);
  assert.match(promoteProblem(one), /at least 2 runs/);
  // A fix that waits for the scanner does not count yet. A run whose servers were deleted first never counts.
  const waiting = pkg([run("2026-11-11T01:00:00Z", 3, "agrees"), run("2026-11-11T02:00:00Z", 2, "waiting"), run("2026-11-11T03:00:00Z", 4, "not-checked")]);
  assert.deepEqual([waiting.streak, waiting.open, waiting.clean], [3, 2, false]);
  assert.match(promoteProblem(waiting), /3 of 5 fixes in a row\. 2 fixes wait for the scanner/);
  const clean = pkg([run("2026-11-11T01:00:00Z", 3, "agrees"), run("2026-11-11T02:00:00Z", 2, "agrees")]);
  assert.deepEqual([clean.streak, clean.streakRuns, clean.clean], [CLEAN_FIXES, 2, true]);
  assert.equal(promoteProblem(clean), "");
  assert.equal(recordText(clean), "5 fixes in a row from 2 runs, each read back from the server and confirmed by the scanner.");
});

test("a fix that did not complete, a roll-back or a scanner that disagrees sets the count back to 0", () => {
  const good = [run("2026-11-11T01:00:00Z", 3, "agrees"), run("2026-11-11T02:00:00Z", 3, "agrees")];
  for (const bad of [run("2026-11-11T03:00:00Z", 1, "waiting", [{ status: "not-fixed" }]), run("2026-11-11T03:00:00Z", 0, "not-checked", [{ status: "rolled-back" }, { status: "needs-person" }]),
    run("2026-11-11T03:00:00Z", 2, "disagrees")]) {
    const r = pkg([...good, bad]);
    assert.deepEqual([r.streak, r.streakRuns, r.clean], [0, 0, false]);
    assert.ok(r.lastBreak?.why);
    // The count starts again after it.
    const again = pkg([...good, bad, run("2026-11-11T04:00:00Z", 3, "agrees"), run("2026-11-11T05:00:00Z", 2, "agrees")]);
    assert.equal(again.clean, true);
  }
  // The order in the log does not matter: the time of each fix does. A server that was not started does not count against the type.
  const mixed = pkg([run("2026-11-11T05:00:00Z", 2, "agrees", [{ status: "not-started" }]), run("2026-11-11T03:00:00Z", 0, "not-checked", [{ status: "not-fixed" }]), run("2026-11-11T04:00:00Z", 3, "agrees")]);
  assert.deepEqual([mixed.streak, mixed.failures, mixed.clean], [5, 1, true]);
});

test("the two fix types have their own record; a restart type can never be promoted", () => {
  const log = [run("2026-11-11T01:00:00Z", 3, "agrees", [{ status: "not-fixed", restart: true }]), run("2026-11-11T02:00:00Z", 2, "agrees", [{ status: "fixed", restart: true }])];
  assert.equal(pkg(log).clean, true); // the failed restart fix is not held against the no-restart type
  const restart = earnedRecord(log).find((t) => t.id === "package-restart")!;
  assert.deepEqual([restart.failures, restart.streak, restart.clean], [1, 1, false]);
  assert.match(promoteProblem(restart), /always waits for Approve/);
});

test("a promotion holds until a fix does not hold, or a person stops it", () => {
  const good = [run("2026-11-11T01:00:00Z", 3, "agrees"), run("2026-11-11T02:00:00Z", 3, "agrees")];
  const promoted = [...good, line("promoted", "2026-11-11T03:00:00Z")];
  const p = pkg(promoted).promoted!;
  assert.deepEqual([p.who, p.limit, p.runs], ["Sample Manager (Manager)", 2, 0]);
  assert.equal(promoteProblem(pkg(promoted)), "This fix type is promoted already.");
  // A fix that started with no Approve is counted on the promotion.
  const auto = run("2026-11-11T04:00:00Z", 2, "agrees", [], { auto: { type: "package", promotionId: p.entryId, promotedBy: p.who, promotedAt: p.at } });
  assert.equal(pkg([...promoted, auto]).promoted?.runs, 1);
  // A fix that does not complete ends the promotion at once, also before the bridge has written its own line.
  const failed = run("2026-11-11T05:00:00Z", 0, "not-checked", [{ status: "not-fixed" }]);
  const after = pkg([...promoted, auto, failed]);
  assert.equal(after.promoted, undefined);
  assert.equal(after.demoted?.who, "Defense Factory, by itself");
  // A person stops it: the record stays, so it can be promoted again.
  const stopped = pkg([...promoted, line("demoted", "2026-11-11T06:00:00Z", { who: "Sample Ops One (Ops engineer)", outcome: "Stopped by a person.", earned: { type: "package", why: "stopped" } })]);
  assert.deepEqual([stopped.promoted, stopped.demoted?.who, stopped.clean], [undefined, "Sample Ops One (Ops engineer)", true]);
  // A sample line and a line from a memory file never count, and never promote.
  const foreign = pkg([...good.map((e) => ({ ...e, imported: "2026-11-11T07:00:00Z" })), { ...line("promoted", "2026-11-11T03:00:00Z"), imported: "2026-11-11T07:00:00Z" },
    { ...run("2026-11-11T01:00:00Z", 9, "agrees"), mode: "MOCK" } as LedgerEntry]);
  assert.deepEqual([foreign.streak, foreign.promoted], [0, undefined]);
});

test("with no Approve: all fixes of the notice or none; never critical, never a restart, never above the limit", () => {
  const g = (pkgName: string, servers: string[], extra: Partial<FixGroup> = {}): FixGroup =>
    ({ id: pkgName, pkg: pkgName, fixedVersion: "1", urgency: "soon", cves: [], servers: servers.map((name) => ({ name, installed: "0" })), why: "", ...extra });
  assert.deepEqual(autoPick([], 2), { groups: [], why: "" });
  const two = [g("vim", ["a", "b"]), g("bind", ["a"])];
  assert.equal(autoPick(two, 2).groups.length, 2);
  assert.match(autoPick(two, 1).why, /touches 2 servers, and the limit of the promotion is 1\. This notice waits for Approve\./);
  assert.match(autoPick([...two, g("kernel", ["a"], { restart: true })], 2).why, /needs a restart/);
  assert.deepEqual(autoPick([...two, g("rsync", ["a"], { critical: "rated critical" })], 2).groups, []);
});

test("a notice recorded from the console never starts a fix by itself (recordOnly)", () => {
  assert.equal(startsByItself({ recordOnly: true }), false);
  assert.equal(startsByItself({}), true, "the old page's drop: an earned type may start, as before");
  assert.equal(startsByItself({ recordOnly: "true" }), true, "only the boolean counts");
});
