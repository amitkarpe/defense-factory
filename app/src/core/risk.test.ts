import { test } from "node:test";
import assert from "node:assert/strict";
import type { CveIntel } from "./intel.ts";
import { leftOut, leftOutWords, ratingRank, riskFirst } from "./risk.ts";

const cve = (n: number) => `CVE-2026-${1000 + n}`;
const intel = (n: number, listed: boolean, score?: number): CveIntel => ({
  cve: cve(n),
  kev: listed ? { state: "listed", since: "2026-01-02" } : { state: "not-listed" },
  epss: score === undefined ? { state: "no-score" } : { state: "scored", score, percentile: 0.5, date: "2026-12-09" },
});
const row = (name: string, n: number, rating = "Low") => ({ name, cves: [cve(n)], rating });
const ROWS = [row("a", 1), row("b", 2, "Critical"), row("c", 3), row("zzz-used", 4)];
const INTEL = [intel(1, false, 0.01), intel(2, false, 0.01), intel(3, false, 0.9), intel(4, true, 0.02)];
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

test("a flaw on the CISA list comes first however late its name sorts, then EPSS, then the rating", () => {
  assert.deepEqual(names(riskFirst(ROWS, (r) => r.cves, INTEL, (r) => ratingRank(r.rating))), ["zzz-used", "c", "b", "a"]);
});

test("with no evidence read the cut is by rating, and says it does not know the rest", () => {
  const none: CveIntel[] = ROWS.map((r) => ({ cve: r.cves[0], kev: { state: "not-read" }, epss: { state: "not-read" } }));
  assert.deepEqual(names(riskFirst(ROWS, (r) => r.cves, none, (r) => ratingRank(r.rating))), ["b", "a", "c", "zzz-used"]);
  assert.equal(leftOutWords(leftOut(ROWS, (r) => r.cves, none)), "Whether any of those not shown is on the CISA list is not known. Highest EPSS not shown: not known.");
});

test("the left-out line states what is on the CISA list and the highest EPSS", () => {
  assert.equal(leftOutWords(leftOut(ROWS.slice(0, 2), (r) => r.cves, INTEL)), "No CVE number of those not shown is on the CISA list. Highest EPSS not shown: 1%.");
  assert.equal(leftOutWords(leftOut(ROWS.slice(3), (r) => r.cves, INTEL)), "1 of those not shown is on the CISA list of flaws that attackers use. Highest EPSS not shown: 2%.");
  // One number without evidence: nothing is claimed for the whole of it.
  assert.equal(leftOut([row("x", 99), ROWS[0]], (r) => r.cves, INTEL).topEpss, null);
});

test("a critical flaw with no EPSS score yet is not cut before low rows with a known low score", () => {
  const rows = [row("low-1", 1), row("low-2", 2), row("new-critical", 5, "Critical")];
  assert.deepEqual(names(riskFirst(rows, (r) => r.cves, [intel(1, false, 0.001), intel(2, false, 0.001), intel(5, false)], (r) => ratingRank(r.rating))), ["new-critical", "low-1", "low-2"]);
  // The same when its numbers were not read at all.
  assert.equal(riskFirst(rows, (r) => r.cves, [intel(1, false, 0.001), intel(2, false, 0.001)], (r) => ratingRank(r.rating))[0].name, "new-critical");
});
