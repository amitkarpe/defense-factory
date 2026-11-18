// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: a bucket of other work or of another lab is report only: no fix.
// Goal 16 (Issue #46): the S3 rules of Prowler on this project's sample buckets. A bucket of other work is never offered a fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixOffers, fixTargets, groupFails, readProwler, ruleOutcome, ruleProofOk, ruleRows, type FixTarget } from "./rules.ts";
import { sampleBucketPrefix } from "./labname.ts";

// The shape of Prowler's JSON-OCSF record for a bucket, as read from the lab account (names invented).
const record = (rule: string, status: "PASS" | "FAIL", name: string, labels: string[]) => ({
  metadata: { event_code: rule }, status_code: status, severity: "Medium", finding_info: { title: `${rule} title` },
  resources: [{ name, type: "AwsS3Bucket", group: { name: "s3" }, labels, data: { metadata: { name } } }],
});
const OURS = ["owner:amit", "project:defense-factory", "Lab:worker1", "purpose:s3-sample"];
const A = "defense-factory-worker1-sample-a-1a2b3c", B = "defense-factory-worker1-sample-b-1a2b3c";
const RULES = ["s3_bucket_level_public_access_block", "s3_bucket_secure_transport_policy", "s3_bucket_object_versioning"];
const before = readProwler([
  record(RULES[0], "FAIL", A, OURS), record(RULES[0], "PASS", B, OURS),
  record(RULES[1], "FAIL", A, OURS), record(RULES[1], "PASS", B, OURS),
  record(RULES[2], "FAIL", A, OURS), record(RULES[2], "FAIL", B, OURS),
  // Other work in the account: the same failed rules, with no project tag, or another lab's tag. Report only.
  record(RULES[1], "FAIL", "someone-elses-bucket", ["owner:someone"]),
  record(RULES[2], "FAIL", "defense-factory-worker2-sample-a-1a2b3c", ["project:defense-factory", "Lab:worker2"]),
  // Rules that this project cannot fix here (a KMS key, a log bucket): a person looks.
  record("s3_bucket_kms_encryption", "FAIL", A, OURS), record("s3_bucket_server_access_logging_enabled", "FAIL", A, OURS),
], "worker1");

test("a failed S3 rule on this lab's own bucket has a fix, and the ref is the bucket name", () => {
  const mine = before.filter((f) => f.ours && f.status === "FAIL" && f.fix);
  assert.deepEqual(mine.map((f) => `${f.fix}|${f.ref}`).sort(), [`block-public|${A}`, `bucket-tls|${A}`, `bucket-versioning|${A}`, `bucket-versioning|${B}`].sort());
});

test("a bucket of other work, or of another lab, is report only: no fix, not ours", () => {
  const other = before.filter((f) => f.ref === "someone-elses-bucket" || f.ref.includes("worker2"));
  assert.equal(other.length, 2);
  assert.ok(other.every((f) => !f.ours && !f.fix));
  assert.ok(!fixTargets(before).some((t) => t.ref === "someone-elses-bucket" || t.ref.includes("worker2")));
});

test("KMS encryption and server access logging have no fix here: a person looks", () => {
  const person = groupFails(before.filter((f) => f.ours && !f.fix)).map((g) => g.rule).sort();
  assert.deepEqual(person, ["s3_bucket_kms_encryption", "s3_bucket_server_access_logging_enabled"]);
});

test("the page offers three bucket fixes, each with the buckets it changes", () => {
  const offers = fixOffers(before).filter((o) => ["block-public", "bucket-tls", "bucket-versioning"].includes(o.fix));
  assert.deepEqual(offers.map((o) => [o.fix, o.targets.length]), [["block-public", 1], ["bucket-tls", 1], ["bucket-versioning", 2]]);
  assert.ok(offers.every((o) => o.ticked));
});

test("the proof: only PASS in the new check proves a bucket fix", () => {
  const targets: FixTarget[] = fixTargets(before);
  const pass = (rule: string, name: string) => record(rule, "PASS", name, OURS);
  const after = readProwler([pass(RULES[0], A), pass(RULES[1], A), pass(RULES[2], A), pass(RULES[2], B)], "worker1");
  const rows = ruleRows(before, after, targets);
  const results = targets.map((t) => ({ fix: t.fix, resource: t.resource, status: "fixed" as const, note: "" }));
  assert.equal(ruleProofOk({ results, rows }), true);
  assert.match(ruleOutcome({ results, rows }), /4 of 4 approved findings pass now/);
  // One bucket's versioning is not in the new check: that is not proof.
  const unseen = ruleRows(before, readProwler([pass(RULES[0], A), pass(RULES[1], A), pass(RULES[2], A)], "worker1"), targets);
  assert.equal(ruleProofOk({ results, rows: unseen }), false);
  // No change was made at all: a proof of nothing is not a proof, even when no approved finding is listed.
  assert.equal(ruleProofOk({ results: [], rows }), false);
  assert.equal(ruleProofOk({ results: [], rows: [] }), false);
});

test("the sample bucket prefix is this lab's name", () => {
  assert.equal(sampleBucketPrefix({ name: "worker1" }), "defense-factory-worker1-sample-");
  assert.ok(A.startsWith(sampleBucketPrefix({ name: "worker1" })) && !A.startsWith(sampleBucketPrefix({ name: "worker2" })));
});
