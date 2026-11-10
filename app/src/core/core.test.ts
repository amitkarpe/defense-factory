import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdvisory, mergeAdvisories, MAX_BYTES } from "./advisory.ts";
import { compareVersions, matchAdvisory, countServers } from "./match.ts";
import { makePlan, runPlan, type FixProvider, type Plan } from "./run.ts";
import { summarize } from "./ledger.ts";
import { SAMPLE_ADVISORY_CSV, SAMPLE_SERVERS } from "../data/sample.ts";

test("reads CSV with quotes, other column names and bad rows", () => {
  const csv = 'CVE ID,Software,Fixed In,Rating,Summary\r\ncve-2023-38545,curl,v8.4.0,CRITICAL,"heap, overflow ""bad"""\r\n,openssl,3.0.7,High,x\r\nCVE-2022-3602,openssl,,High,x\r\nCVE-2022-3602,open ssl;rm,3.0.7,High,x\r\n';
  const r = parseAdvisory(csv, "a.csv");
  assert.equal(r.items.length, 1);
  assert.deepEqual({ ...r.items[0] }, { cve: "CVE-2023-38545", pkg: "curl", fixedVersion: "8.4.0", severity: "critical", title: 'heap, overflow "bad"', source: "a.csv" });
  assert.equal(r.problems.length, 3);
});

test("reads JSON, drops repeats, refuses junk and oversized files", () => {
  const json = JSON.stringify({ items: [{ cve: "CVE-2022-3602", package: "openssl", fixedVersion: "3.0.7" }, { cve: "CVE-2022-3602", package: "OpenSSL", fixed_version: "3.0.7" }, 7] });
  const r = parseAdvisory(json, "a.json");
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].severity, "unknown");
  assert.equal(r.problems.length, 1);
  assert.equal(parseAdvisory("{not json", "b.json").items.length, 0);
  assert.equal(parseAdvisory("hello world\nno columns", "c.csv").items.length, 0);
  assert.equal(parseAdvisory("x".repeat(MAX_BYTES + 1), "d.csv").problems.length, 1);
  assert.equal(mergeAdvisories([r, r]).items.length, 1);
});

test("compares versions and refuses to guess", () => {
  assert.equal(compareVersions("3.0.5", "3.0.7"), -1);
  assert.equal(compareVersions("4.17.21", "4.17.21"), 0);
  assert.equal(compareVersions("8.10.0", "8.4.0"), 1);
  assert.equal(compareVersions("1:3.0.5", "3.0.7"), -1);
  assert.equal(compareVersions("3.0", "3.0.0"), 0);
  assert.equal(compareVersions("3.0.rc1", "3.0.7"), null);
  assert.equal(compareVersions("latest", "3.0.7"), null);
});

test("sample advisory gives three groups, one person item, one package not here", () => {
  const { items } = parseAdvisory(SAMPLE_ADVISORY_CSV, "s.csv");
  const m = matchAdvisory(items, SAMPLE_SERVERS);
  assert.deepEqual(m.groups.map((g) => [g.pkg, g.urgency, g.servers.length, g.cves.length]),
    [["curl", "urgent", 2, 2], ["openssl", "soon", 3, 2], ["lodash", "routine", 2, 1]]);
  assert.equal(countServers(m.groups), 7);
  assert.deepEqual(m.needsPerson.map((p) => p.server), ["lab-db-1"]);
  assert.deepEqual(m.notHere, ["log4j-core"]);
});

function fake(apply: FixProvider["apply"], check: FixProvider["check"]): FixProvider & { applies: number; checks: number } {
  const p = { mode: "MOCK" as const, applies: 0, checks: 0,
    apply: async (t: Parameters<FixProvider["apply"]>[0]) => { p.applies++; return apply(t); },
    check: async (t: Parameters<FixProvider["check"]>[0]) => { p.checks++; return check(t); } };
  return p;
}
const plan = (): Plan => ({ createdAt: "t", files: ["f"], digest: "d", targets: [{ server: "s1", pkg: "curl", fixedVersion: "8.4.0" }] });
const noSleep = async () => {};

test("the check repeats until the scanner catches up; the fix runs once", async () => {
  let n = 0;
  const p = fake(async () => "applied", async () => (++n < 3 ? "scanning" : "fixed"));
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "fixed");
  assert.equal(r.checks, 3);
  assert.equal(p.applies, 1);
});

test("three checks, then not fixed, with no second fix attempt", async () => {
  const p = fake(async () => "applied", async () => "still-affected");
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "not-fixed");
  assert.equal(p.checks, 3);
  assert.equal(p.applies, 1);
  assert.deepEqual(summarize([r]), { fixed: 0, total: 1, open: [`s1: curl. ${r.note}`] });
});

test("an unknown fix result goes to a person and is never retried", async () => {
  const p = fake(async () => { throw new Error("timeout"); }, async () => "fixed");
  const [r] = await runPlan(plan(), p, { sleep: noSleep });
  assert.equal(r.status, "needs-person");
  assert.equal(p.applies, 1);
  assert.equal(p.checks, 0);
});

test("the plan digest is stable for the same selection and changes with it", async () => {
  const { items } = parseAdvisory(SAMPLE_ADVISORY_CSV, "s.csv");
  const { groups } = matchAdvisory(items, SAMPLE_SERVERS);
  const a = await makePlan(["s.csv"], groups);
  const b = await makePlan(["s.csv"], [...groups].reverse());
  const c = await makePlan(["s.csv"], groups.slice(1));
  assert.equal(a.digest, b.digest);
  assert.notEqual(a.digest, c.digest);
  assert.equal(a.targets.length, 7);
});
