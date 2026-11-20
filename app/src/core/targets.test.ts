// Goal D (Issue #172), SAMPLE interim: the finding key and the isolation of targets. Pure, no AWS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runTargets, scopedKey, type Fixture, type Target } from "./targets.ts";

const RULE = "s3-block-public-access";
const A: Target = { alias: "Sample A", region: "region-a" };
const B: Target = { alias: "Sample B", region: "region-b" };
const dup: Fixture = () => [{ rule: RULE, resource: "shared-logs", status: "FAIL" }];
const known = (b: Fixture) => new Map([["Sample A", { target: A, fixture: dup }], ["Sample B", { target: B, fixture: b }]]);

test("the key starts with the alias: alias, region, resource, rule", () => {
  assert.equal(scopedKey("Sample A", "region-a", { rule: RULE, resource: "shared-logs" }), `Sample A|region-a|shared-logs|${RULE}`);
});

test("the same resource name in two targets stays two findings with two keys", () => {
  const [a, b] = runTargets(RULE, ["Sample A", "Sample B"], known(dup));
  assert.notEqual(a.findings[0].key, b.findings[0].key);
  assert.deepEqual([a.counts, b.counts], [{ fail: 1, pass: 0 }, { fail: 1, pass: 0 }]);
  assert.ok(a.audit.every((l) => l.startsWith("Sample A")) && b.audit.every((l) => l.startsWith("Sample B")));
});

test("a failed fixture is not checked (no counts), and the other target stays visible", () => {
  const [a, b] = runTargets(RULE, ["Sample A", "Sample B"], known(() => { throw new Error("boom"); }));
  assert.equal(a.state, "checked");
  assert.equal(a.findings.length, 1);
  assert.equal(b.state, "not-checked");
  assert.equal(b.counts, null);
  assert.deepEqual(b.findings, []);
  assert.ok(!JSON.stringify(b).includes("boom")); // the error's words do not leave
});

test("an unknown target is not checked, and a name given twice is one target", () => {
  const out = runTargets(RULE, ["Sample A", "Nope", "Sample A", "constructor"], known(dup));
  assert.deepEqual(out.map((r) => [r.target, r.state]), [["Sample A", "checked"], ["Nope", "not-checked"], ["constructor", "not-checked"]]);
});
