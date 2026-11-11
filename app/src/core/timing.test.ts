// Learned timing (Goal 17): the wait for the scanner follows what real fixes showed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { learnedPause, learnedTiming, timingLine, timingText, timingType } from "./timing.ts";
import { scannerPause, type LedgerEntry } from "./ledger.ts";

let n = 0;
function run(at: string, seconds: number | undefined, extra: { restart?: boolean; state?: string; mode?: string; imported?: string } = {}): LedgerEntry {
  return { id: `run-${++n}`, at, kind: "approved", mode: extra.mode ?? "LAB", who: "", what: "", outcome: "", ...(extra.imported ? { imported: extra.imported } : {}),
    proof: { plan: {}, results: [{ server: "lab-a", pkg: "curl", status: "fixed", ...(extra.restart ? { restart: true } : {}) }], finishedAt: at, openItems: [],
      scanner: { state: extra.state ?? "agrees", at, note: "", ...(seconds ? { seconds } : {}) } } } as unknown as LedgerEntry;
}
const day = (i: number) => `2026-11-${String(i).padStart(2, "0")}T01:00:00Z`;

test("the timing of each fix type comes from the newest confirmed fixes of this Mac", () => {
  assert.deepEqual(learnedTiming([]), []);
  const log = [run(day(1), 97), run(day(2), 65), run(day(3), 127), run(day(4), 34, { restart: true }), run(day(5), 96, { restart: true }),
    run(day(6), undefined, { state: "waiting" }), run(day(7), 500, { state: "disagrees" }), run(day(8), 5, { mode: "MOCK" }), run(day(9), 5, { imported: day(9) })];
  const [pkg, restart] = ["package", "package-restart"].map((type) => learnedTiming(log).find((t) => t.type === type)!);
  assert.deepEqual(pkg, { type: "package", runs: 3, fastest: 65, usual: 97, slowest: 127 });
  assert.deepEqual([restart.runs, restart.fastest, restart.slowest], [2, 34, 96]);
  assert.equal(timingType({ results: [{ status: "fixed", restart: true }, { status: "fixed" }] } as never), "package-restart");
  assert.equal(timingType({ results: [{ status: "not-fixed", restart: true }, { status: "fixed" }] } as never), "package");
  // Only the newest 10 count, so the timing follows the scanner as it is now.
  const many = Array.from({ length: 14 }, (_, i) => run(day(i + 1), i < 4 ? 900 : 60 + i));
  assert.deepEqual(learnedTiming(many)[0], { type: "package", runs: 10, fastest: 64, usual: 68, slowest: 73 });
});

test("the looks at the scanner follow the learned timing; with nothing learned the fixed rhythm stays", () => {
  const t = { type: "package" as const, runs: 5, fastest: 65, usual: 97, slowest: 127 };
  // No look before most of the fastest time; then every 10 seconds until well after the slowest; then the slow rhythm.
  assert.equal(learnedPause(0, t), 39_000);
  assert.equal(learnedPause(20_000, t), 19_000);
  assert.equal(learnedPause(39_000, t), 10_000);
  assert.equal(learnedPause(180_000, t), 10_000);
  assert.equal(learnedPause(200_000, t), scannerPause(200_000));
  assert.equal(learnedPause(0, { ...t, fastest: 5 }), 15_000); // never sooner than 15 seconds
  // A test can cap every pause. Nothing learned (or too few fixes): the fixed rhythm.
  assert.equal(learnedPause(0, t, 2000), 2000);
  assert.equal(learnedPause(0, undefined), scannerPause(0));
  assert.equal(learnedPause(0, { ...t, runs: 2 }), scannerPause(0));
  assert.equal(timingText({ ...t, runs: 2 }), "");
  assert.equal(timingText(t), "It usually agrees about 2 minutes after a fix of this type (the last 5 fixes: 65 seconds to about 2 minutes).");
  assert.match(timingLine("package", [t]), /^Scanner timing, learned: .* The page looks first after 39 seconds, then every 10 seconds\.$/);
  assert.equal(timingLine("package", [{ ...t, runs: 1 }]), "Scanner timing: 1 of 3 confirmed fixes. Not learned yet.");
  assert.equal(timingLine("package-restart", [t]), "Scanner timing: no confirmed fix yet.");
});
