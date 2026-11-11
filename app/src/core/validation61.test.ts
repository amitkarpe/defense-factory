// The findings of validation cycle 2 (Issue #61). The lab steps run on the lab data shape, with no lab:
// the same calls the bridge makes in its drop (match, already fixed, scanner behind) and in finishRun (run, left out, proof).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdvisoryItem } from "./advisory.ts";
import { parseAdvisory } from "./advisory.ts";
import { dropAlreadyFixed, foldBehind, isFixed, matchFindings, olderThanAdvisory, type Finding, type Installed } from "./lab.ts";
import { leftOutOf, leftOutSum, leftOutText, summarize, unreadRows } from "./ledger.ts";
import { makePlan, runPlan, type FixProvider } from "./run.ts";
import { readEvents, trailSummary } from "./trail.ts";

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
  const folded = foldBehind(matchFindings(items, findings), olderThanAdvisory(items, findings, now), items);
  let match = dropAlreadyFixed(folded.match, now);
  match = { ...match, needsPerson: [...match.needsPerson, ...folded.behind] };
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

test("#61/1: a server at the scanner's fixed version but below the advisory's stays in the fix, not \"already fixed\" and \"needs a person\"", () => {
  const items = [row("CVE-2026-11111", "openssl", "3.2.2-1.amzn2023.0.2"), row("CVE-2026-14457", "openssl", "3.5.8-1.amzn2023.0.1")];
  const pkgs = [{ name: "openssl", installed: "1:3.2.2-1.amzn2023.0.1", fixed: "1:3.2.2-1.amzn2023.0.2" }];
  const findings: Finding[] = [{ server: "defense-factory-lab-b", cve: "CVE-2026-11111", severity: "high", packages: pkgs }];
  // The scanner is behind: lab-b already has the scanner's fix, but not the advisory's.
  const now = new Map([["defense-factory-lab-b", installed("1:3.2.2-1.amzn2023.0.2")]]);
  const folded = foldBehind(matchFindings(items, findings), olderThanAdvisory(items, findings, now), items);
  const match = dropAlreadyFixed(folded.match, now);
  assert.deepEqual(folded.behind, []);
  assert.deepEqual(match.alreadyFixed, []);
  assert.deepEqual(match.groups.map((g) => [g.pkg, g.fixedVersion, g.servers.map((s) => s.name)]), [["openssl", "3.5.8-1.amzn2023.0.1", ["defense-factory-lab-b"]]]);
});

test("#61/1: a CVE shared with another package does not pull an item into that package's fix", () => {
  const items = [row("CVE-2026-1", "openssl", "3.0.8"), row("CVE-2026-2", "openssl", "3.5.8")];
  const findings: Finding[] = [{ server: "s", cve: "CVE-2026-1", severity: "high", packages: [{ name: "nodejs", installed: "18.1.0", fixed: "18.2.0" }] }];
  const now = new Map<string, Installed>([["s", { kernel: "", packages: new Map([["openssl", ["3.0.1"]], ["nodejs", ["18.1.0"]]]) }]]);
  const folded = foldBehind(matchFindings(items, findings), olderThanAdvisory(items, findings, now), items);
  assert.equal(folded.match.groups[0].fixedVersion, "18.2.0");
  assert.deepEqual(folded.behind.map((p) => [p.server, p.pkg]), [["s", "openssl"]]);
});

test("#61/5: a picture is not text; a mail with one bad character still is", async () => {
  const { looksBinary } = await import("./advisory.ts");
  assert.ok(looksBinary("\u0089PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR"));
  assert.ok(looksBinary("\uFFFD".repeat(20) + "abc"));
  assert.ok(!looksBinary("Subject: Patch now \uFFFD\nPlease update OpenSSH. CVE-2024-6387."));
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

test("#64/4: a send of a check document that changes nothing counts as a read-only call, not a change", () => {
  const send = (doc: string) => ({ CloudTrailEvent: JSON.stringify({ eventTime: "2026-11-11T00:09:39Z", eventName: "SendCommand", eventSource: "ssm.amazonaws.com", readOnly: false,
    userIdentity: { type: "AssumedRole", arn: "arn:aws:sts::1:assumed-role/defense-factory-bridge/s" }, requestParameters: { documentName: doc } }) });
  const { writes, reads } = readEvents([send("defense-factory-check-packages"), send("defense-factory-scan-now"), send("defense-factory-update-packages")], "defense-factory-bridge", "s");
  assert.deepEqual(writes.map((w) => w.detail), ["defense-factory-update-packages"]);
  assert.equal(reads, 2);
  // A patch scan line: its AWS-RunPatchBaseline send (Operation=Scan, hidden by AWS) is a read too.
  assert.deepEqual(readEvents([send("AWS-RunPatchBaseline")], "defense-factory-bridge", "s", true), { writes: [], reads: 1 });
  assert.equal(readEvents([send("AWS-RunPatchBaseline")], "defense-factory-bridge", "s").writes.length, 1);
  // A check send that AWS refused stays in the list, so its failure shows.
  const refused = { CloudTrailEvent: JSON.stringify({ ...JSON.parse(send("defense-factory-check-packages").CloudTrailEvent), errorCode: "AccessDenied" }) };
  assert.deepEqual(readEvents([refused], "defense-factory-bridge", "s").writes.map((w) => w.failed), ["AccessDenied"]);
});
