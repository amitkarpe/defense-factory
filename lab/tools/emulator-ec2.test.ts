// The bridge's own EC2 and CloudFormation fixes against the local AWS Emulator (Goal 21, Issue #127). Run by ./ci.sh with an emulator up.
// Setup, shim and rules: emulator-env.ts. Only what the emulator implements is tested; what it does not (docs/discovery/aws-emulator.md) is not.
// Not tested here: image calls (create-image is 501), Systems Manager, and anything about IAM (the emulator does not check IAM).
import test from "node:test";
import assert from "node:assert/strict";
import { bridge, cli, LAB, PROJECT } from "./emulator-env.ts";

const { deleteLeftoverDisk, deleteLeftoverSnapshot, closeInbound, protectStack, STACK } = bridge;
const OURS = `Key=project,Value=${PROJECT} Key=Lab,Value=${LAB.name}`.split(" ");
const j = (args: string[]) => JSON.parse(cli(args));
const tag = (id: string) => cli(["ec2", "create-tags", "--resources", id, "--tags", ...OURS]);
const disk = (withTags: boolean): string => {
  const id: string = j(["ec2", "create-volume", "--availability-zone", "us-east-1a", "--size", "1"]).VolumeId;
  if (withTags) tag(id);
  return id;
};
const volumes = (): string[] => j(["ec2", "describe-volumes"]).Volumes.map((v: { VolumeId: string }) => v.VolumeId);
const snapshotsAtStart = j(["ec2", "describe-snapshots", "--owner-ids", "self"]).Snapshots;
const volumesAtStart = volumes(); // an emulator may already hold things; the last test checks that these tests added nothing

test("a disk: one of another owner (no tags) is refused and stays; one of ours is deleted, and the emulator shows it gone", async () => {
  const other = disk(false), mine = disk(true);
  try {
    const r = await deleteLeftoverDisk(other);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /not an unused disk of this lab/);
    assert.ok(volumes().includes(other));
    assert.equal((await deleteLeftoverDisk("vol-not-a-disk")).status, "NotSent");
    assert.equal((await deleteLeftoverDisk(mine)).status, "Success");
    assert.ok(!volumes().includes(mine), "the read back shows the disk gone");
  } finally { cli(["ec2", "delete-volume", "--volume-id", other]); }
});

test("a snapshot: one without our tags is refused and stays; one of ours is deleted, and the emulator shows it gone", async () => {
  const vol = disk(true);
  const make = (withTags: boolean): string => {
    const id: string = j(["ec2", "create-snapshot", "--volume-id", vol, "--description", "emulator test"]).SnapshotId;
    if (withTags) tag(id);
    return id;
  };
  const snaps = (): string[] => j(["ec2", "describe-snapshots", "--owner-ids", "self"]).Snapshots.map((s: { SnapshotId: string }) => s.SnapshotId);
  const other = make(false), mine = make(true);
  try {
    const r = await deleteLeftoverSnapshot(other);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /not a snapshot of this lab/);
    assert.ok(snaps().includes(other));
    assert.equal((await deleteLeftoverSnapshot(mine)).status, "Success");
    assert.ok(!snaps().includes(mine), "the read back shows the snapshot gone");
  } finally { cli(["ec2", "delete-snapshot", "--snapshot-id", other]); cli(["ec2", "delete-volume", "--volume-id", vol]); }
});

test("a security group: one without our tags keeps its open rule; one of ours loses only the rules open to the internet", async () => {
  const group = (name: string, withTags: boolean): string => {
    const id: string = j(["ec2", "create-security-group", "--group-name", `${name}-${Date.now()}`, "--description", "emulator test"]).GroupId;
    cli(["ec2", "authorize-security-group-ingress", "--group-id", id, "--protocol", "tcp", "--port", "22", "--cidr", "0.0.0.0/0"]);
    cli(["ec2", "authorize-security-group-ingress", "--group-id", id, "--protocol", "tcp", "--port", "443", "--cidr", "10.0.0.0/8"]);
    if (withTags) tag(id);
    return id;
  };
  const cidrs = (id: string): string[] => j(["ec2", "describe-security-group-rules", "--filters", `Name=group-id,Values=${id}`]).SecurityGroupRules
    .filter((r: { IsEgress: boolean }) => !r.IsEgress).map((r: { CidrIpv4: string }) => r.CidrIpv4).sort();
  const other = group("other", false), mine = group("mine", true);
  try {
    const r = await closeInbound(other);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /not a security group of this lab/);
    assert.deepEqual(cidrs(other), ["0.0.0.0/0", "10.0.0.0/8"]);
    const done = await closeInbound(mine);
    assert.deepEqual([done.status, done.removed], ["Success", 1]);
    assert.deepEqual(cidrs(mine), ["10.0.0.0/8"]);
    assert.deepEqual([(await closeInbound(mine)).status, (await closeInbound(mine)).removed], ["Success", 0]); // a second run finds nothing to do
  } finally { for (const id of [other, mine]) cli(["ec2", "delete-security-group", "--group-id", id]); }
});

/** The emulator deletes a stack in the background (DELETE_IN_PROGRESS, then gone, about a second). Wait until it is gone before the name is used again. */
const deleteStack = async (name: string) => {
  cli(["cloudformation", "delete-stack", "--stack-name", name]);
  for (let i = 0; i < 40; i++) {
    try { cli(["cloudformation", "describe-stacks", "--stack-name", name]); } catch { return; }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the emulator still shows stack ${name} 20 s after its delete`);
};

test("termination protection: only this lab's own stack, only with our tag; the emulator shows it on", async () => {
  const template = JSON.stringify({ Resources: { B: { Type: "AWS::S3::Bucket" } } });
  const protectedOn = (name: string): boolean => j(["cloudformation", "describe-stacks", "--stack-name", name]).Stacks[0].EnableTerminationProtection;
  assert.equal((await protectStack("some-other-stack")).status, "NotSent"); // not our stack name: refused before any call
  // Our stack's name, but without our project tag: refused.
  cli(["cloudformation", "create-stack", "--stack-name", STACK, "--template-body", template]);
  try {
    const r = await protectStack(STACK);
    assert.equal(r.status, "NotSent");
    assert.match(r.error ?? "", /not a stack of this project/);
    assert.equal(protectedOn(STACK), false);
  } finally { await deleteStack(STACK); }
  // With our tag: sent, and read again.
  cli(["cloudformation", "create-stack", "--stack-name", STACK, "--template-body", template, "--tags", `Key=project,Value=${PROJECT}`]);
  try {
    assert.equal((await protectStack(STACK)).status, "Success");
    assert.equal(protectedOn(STACK), true);
  } finally {
    cli(["cloudformation", "update-termination-protection", "--stack-name", STACK, "--no-enable-termination-protection"]);
    await deleteStack(STACK);
  }
});

test("plant and clear leaves zero: no disk, snapshot or stack of these tests is left", () => {
  assert.deepEqual(volumes(), volumesAtStart);
  assert.deepEqual(j(["ec2", "describe-snapshots", "--owner-ids", "self"]).Snapshots, snapshotsAtStart);
  assert.deepEqual(j(["cloudformation", "describe-stacks"]).Stacks.filter((s: { StackName: string }) => s.StackName === STACK), []);
});
