// Safety rule (docs/TESTING.md): Nothing that is not ours is touched, a change applies once, and only a plain name reaches a command. Here: the bridge's S3 code touches only this lab's own buckets (tested on the local emulator, no AWS).
// The bridge's own S3 code against the local Floci (Goal 21, Issue #127; Floci since Goal 22, Issue #138). Run by ./ci.sh with an emulator up (lab/tools/emulator.sh up).
// Setup, shim and rules: emulator-env.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { bridge, cli, LAB, sampleBucketPrefix, PROJECT } from "./emulator-env.ts";

const { blockPublic, bucketVersioning, bucketTls, bucketBlockOn, bucketVersioningOn, bucketTlsOn, TLS_POLICY } = bridge;
const prefix = sampleBucketPrefix(LAB);
const bucket = (n: string) => `${prefix}${n}`;
const tagged = (name: string) => cli(["s3api", "put-bucket-tagging", "--bucket", name, "--tagging",
  `TagSet=[{Key=project,Value=${PROJECT}},{Key=Lab,Value=${LAB.name}}]`]);
/** A sample bucket as the lab plants it: no Block Public Access setting at all (a new bucket in the emulator starts with it on, as in AWS today). */
const make = (name: string, withTags = true) => {
  plant(name);
  if (withTags) tagged(name);
};
function plant(name: string) { cli(["s3api", "create-bucket", "--bucket", name]); cli(["s3api", "delete-public-access-block", "--bucket", name]); }
const mine = (): string[] => (JSON.parse(cli(["s3api", "list-buckets"])).Buckets ?? []).map((b: { Name: string }) => b.Name).filter((n: string) => n.startsWith(prefix));

test("emulator: the account is the emulator's, and nothing of ours is there at the start", () => {
  assert.equal(JSON.parse(cli(["sts", "get-caller-identity"])).Account, "000000000000");
  assert.deepEqual(mine(), []);
});

test("bucket guard: a bucket without our prefix is refused and nothing is sent", async () => {
  const other = "someone-elses-bucket-" + Date.now();
  plant(other);
  try {
    const r = await blockPublic(other);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /not a sample bucket/);
    assert.throws(() => cli(["s3api", "get-public-access-block", "--bucket", other]), /NoSuchPublicAccessBlockConfiguration/); // still nothing there
  } finally { cli(["s3api", "delete-bucket", "--bucket", other]); }
});

test("bucket guard: our prefix without our tags is refused; with them the fix is sent", async () => {
  const name = bucket("guard-" + Date.now());
  make(name, false);
  try {
    const r = await blockPublic(name);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /does not carry/);
    assert.equal(await bucketBlockOn(name).catch(() => false), false);
    tagged(name);
    assert.equal((await blockPublic(name)).status, "Success");
  } finally { cli(["s3api", "delete-bucket", "--bucket", name]); }
});

test("each fix is read again from the emulator: block public access, versioning, and the HTTPS-only rule", async () => {
  const name = bucket("fix-" + Date.now());
  make(name);
  try {
    // Block Public Access first, then the HTTPS-only rule, as the bridge does it. Nothing here is loosened.
    assert.equal(await bucketBlockOn(name).catch(() => false), false);
    assert.equal((await blockPublic(name)).status, "Success");
    assert.equal(await bucketBlockOn(name), true);

    assert.equal(await bucketTlsOn(name).catch(() => false), false);
    assert.equal((await bucketTls(name)).status, "Success");
    assert.equal(await bucketTlsOn(name), true);
    assert.equal(JSON.parse(JSON.parse(cli(["s3api", "get-bucket-policy", "--bucket", name])).Policy).Statement[0].Sid, "DenyInsecureTransport");

    assert.equal(await bucketVersioningOn(name), false);
    assert.equal((await bucketVersioning(name)).status, "Success");
    assert.equal(await bucketVersioningOn(name), true);
  } finally { cli(["s3api", "delete-bucket", "--bucket", name]); }
});

test("a bucket policy is never overwritten: a bucket that has one is left for a person, byte for byte", async () => {
  const name = bucket("policy-" + Date.now());
  make(name);
  const mineAlready = JSON.stringify({ Version: "2012-10-17", Statement: [{ Sid: "Mine", Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: `arn:aws:s3:::${name}/*` }] });
  try {
    cli(["s3api", "put-bucket-policy", "--bucket", name, "--policy", mineAlready]);
    const before = JSON.parse(cli(["s3api", "get-bucket-policy", "--bucket", name])).Policy;
    const r = await bucketTls(name);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /already has a policy/);
    assert.equal(JSON.parse(cli(["s3api", "get-bucket-policy", "--bucket", name])).Policy, before);
    assert.notEqual(before, TLS_POLICY(name));
  } finally { cli(["s3api", "delete-bucket-policy", "--bucket", name]); cli(["s3api", "delete-bucket", "--bucket", name]); }
});

test("plant and clear leaves zero: every bucket this test made is gone", () => {
  assert.deepEqual(mine(), []);
});
