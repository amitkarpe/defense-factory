// The findings of validation cycle 2 (Issue #61). The lab steps run on the lab data shape, with no lab:
// the same calls the bridge makes in its drop (match, already fixed, scanner behind) and in finishRun (run, left out, proof).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvisoryItem } from "./advisory.ts";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, isFixed, matchFindings, olderThanAdvisory, type Finding, type Installed } from "./lab.ts";
import { leftOutOf, leftOutSum, leftOutText, summarize, unreadRows } from "./ledger.ts";
import { makePlan, runPlan, type FixProvider } from "./run.ts";
import { trailSummary } from "./trail.ts";

const row = (cve: string, pkg: string, fixedVersion: string): AdvisoryItem => ({ cve, pkg, fixedVersion, severity: "high", title: "", source: "lab-advisory.csv" });
const installed = (version: string): Installed => ({ kernel: "", packages: new Map([["openssl", [version]], ["openssl-libs", [version]]]) });

/** As in the lab on 11 Nov 2026: the scanner lists openssl on lab-b for one CVE only, and is silent about CVE-2026-14457. */
function labDrop() {
  const items = [row("CVE-2026-11111", "openssl", "3.2.2-1.amzn2023.0.2"), row("CVE-2026-14457", "openssl", "3.5.8-1.amzn2023.0.1")];
  const pkgs = [{ name: "openssl", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }, { name: "openssl-libs", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }];
  const findings: Finding[] = [
    { server: "defense-factory-lab-a", cve: "CVE-2026-11111", severity: "high", packages: pkgs },
    { server: "defense-factory-lab-a", cve: "CVE-2026-14457", severity: "high", packages: pkgs.map((p) => ({ ...p, fixed: "1:3.5.8-1.amzn2023.0.1" })) },
    { server: "defense-factory-lab-b", cve: "CVE-2026-11111", severity: "high", packages: pkgs },
  ];
  const now = new Map([["defense-factory-lab-a", installed("1:3.2.2-1.amzn2023.0.1")], ["defense-factory-lab-b", installed("1:3.2.2-1.amzn2023.0.1")]]);
  // The bridge's drop, step by step.
  let match = dropAlreadyFixed(matchFindings(items, findings), now);
  const folded = foldBehind(match, olderThanAdvisory(items, findings, now), items);
  match = { ...folded.match, needsPerson: [...match.needsPerson, ...folded.behind] };
  return { items, match, before: olderThanAdvisory(items, findings, now) };
}

/** The lab provider's check: the version read back after the fix, compared with the group's packages. */
const readBack = (version: string): FixProvider => ({
  mode: "LAB", apply: async () => "applied",
  check: async (t) => (isFixed(t.packages ?? [{ name: t.pkg, fixed: t.fixedVersion }], !!t.restart, installed(version)) ? "fixed" : "still-affected"),
  evidence: () => `Now ${version.replace(/^\d+:/, "")}.`,
});

test("#61/2: before Approve, one row per server and package: lab-b openssl is in the fix, not also under \"needs a person\"", () => {
  const { match, before } = labDrop();
  // The bug as the validator saw it: the guard alone lists lab-b openssl as "needs a person", next to the fix group.
  assert.deepEqual(before.map((p) => [p.server, p.pkg, p.cves]), [["defense-factory-lab-b", "openssl", ["CVE-2026-14457"]]]);
  assert.match(before[0].reason, /3\.2\.2-1\.amzn2023\.0\.1 is older than the advisory's 3\.5\.8-1\.amzn2023\.0\.1/);
  assert.equal(match.groups.length, 1);
  const g = match.groups[0];
  assert.deepEqual(g.servers.map((s) => s.name), ["defense-factory-lab-a", "defense-factory-lab-b"]);
  assert.deepEqual(g.cves, ["CVE-2026-11111", "CVE-2026-14457"]);
  assert.equal(g.fixedVersion, "3.5.8-1.amzn2023.0.1"); // the advisory's version is the target
  assert.deepEqual(match.needsPerson, []);
});

test("#61/1: the lab proof does not contradict itself: fixed on lab-b means not also \"needs a person\"", async () => {
  const { match } = labDrop();
  const chosen = match.groups;
  const plan = await makePlan(["lab-advisory.csv"], chosen);
  const results = await runPlan(plan, readBack("1:3.5.8-1.amzn2023.0.4"), { pauseMs: 0 });
  assert.deepEqual(results.map((r) => [r.server, r.status]), [["defense-factory-lab-a", "fixed"], ["defense-factory-lab-b", "fixed"]]);
  // finishRun: the proof's open items, the left-out list and the Audit sum.
  const leftOut = leftOutOf(match, chosen, [], "TEST approval by agent");
  const sum = summarize(results);
  const open = [...sum.open, ...leftOut.map(leftOutText)];
  assert.deepEqual(leftOut, []);
  assert.deepEqual(open, []);
  assert.equal(leftOutSum(leftOut), "");
  assert.ok(!open.some((o) => /older than the advisory/.test(o)));
});

test("#61/1: when the read-back is older than the advisory, the fix row says so, and nothing says it is fixed", async () => {
  const { match } = labDrop();
  const plan = await makePlan(["lab-advisory.csv"], match.groups);
  // The repository only had the scanner's version: the advisory's 3.5.8 is not reached.
  const results = await runPlan(plan, readBack("1:3.2.2-1.amzn2023.0.2"), { pauseMs: 0, maxChecks: 1 });
  assert.ok(results.every((r) => r.status !== "fixed"));
  assert.ok(summarize(results).open.length > 0);
});

test("#61/1: a \"needs a person\" item that a chosen fix covers is not left out on the proof (a guard on old lists)", () => {
  const { match } = labDrop();
  const old = { ...match, needsPerson: [{ server: "defense-factory-lab-b", pkg: "openssl", cves: ["CVE-2026-14457"], reason: "The scanner shows no finding, but 3.2.2 is older." }] };
  assert.deepEqual(leftOutOf(old, match.groups, [], "x"), []);
  // Not chosen: it stays open, as skipped and as needs a person.
  assert.deepEqual(leftOutOf(old, [], [], "x").map((l) => l.kind), ["skipped", "person"]);
});

test("#61/1: a server that the scanner is silent about and that has no fix group still needs a person", () => {
  const items = [row("CVE-2026-14457", "openssl", "3.5.8-1.amzn2023.0.1")];
  const now = new Map([["defense-factory-lab-b", installed("1:3.2.2-1.amzn2023.0.1")]]);
  const match = matchFindings(items, []);
  const folded = foldBehind(match, olderThanAdvisory(items, [], now), items);
  assert.equal(folded.match.groups.length, 0);
  assert.deepEqual(folded.behind.map((p) => [p.server, p.pkg]), [["defense-factory-lab-b", "openssl"]]);
});

test("#61/3: AWS's record of young work says it can be late", () => {
  const t = { state: "found" as const, writes: [], reads: 4, role: "defense-factory-bridge", session: "test-agent" };
  assert.match(trailSummary(t, true), /^AWS recorded 0 changes and 4 read-only calls .*AWS shows its record after up to 15 minutes\. Read again later\.$/);
  assert.doesNotMatch(trailSummary(t, false), /15 minutes/);
});

test("#61/7: a CSV with only the column names is not an all-clear", () => {
  const r = parseAdvisory("cve,package,fixed_version,severity\n", "header-only.csv");
  assert.equal(r.items.length, 0);
  assert.deepEqual(unreadRows(r.problems), ["header-only.csv: no rows in this file, only the column names"]);
  assert.deepEqual(parseAdvisory("[]", "empty.json").problems, ["empty.json: no items in this file"]);
});
