// The lesson set against Floci (Goal 22, Issue #138): what Amit's lesson needs, checked with the aws CLI and docker on the local emulator.
// S3 is in emulator-s3.test.ts (through the bridge's own code). Here: SQS, KMS, IAM deny, Lambda, EC2 and ECR push. Setup and rules: emulator-env.ts.
// Not here, and why (docs/discovery/aws-emulator.md): the S3 bucket-policy Deny is not enforced by Floci (differs); EC2 create-snapshot is "UnsupportedOperation" (501).
// An emulator result is never a source for "safe", "no action" or "not ours", and never lab or Prowler proof.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cli, asUser } from "./emulator-env.ts";

const j = (args: string[]) => JSON.parse(cli(args));
const run = Date.now();
const work = mkdtempSync(join(tmpdir(), "df-lessons-"));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const docker = (args: string[], input?: Buffer): string => execFileSync("docker", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "pipe"] });

test("SQS: a message sent is the message received", () => {
  const url: string = j(["sqs", "create-queue", "--queue-name", `lesson-q-${run}`]).QueueUrl;
  try {
    assert.match(url, /^http:\/\/localhost:\d+\//); // Floci names its own port in the queue URL
    cli(["sqs", "send-message", "--queue-url", url, "--message-body", "hello"]);
    assert.equal(j(["sqs", "receive-message", "--queue-url", url]).Messages[0].Body, "hello");
  } finally { cli(["sqs", "delete-queue", "--queue-url", url]); }
});

test("KMS: encrypt then decrypt returns the text", () => {
  const key: string = j(["kms", "create-key"]).KeyMetadata.KeyId;
  writeFileSync(join(work, "plain.txt"), "lesson-secret");
  const blob: string = j(["kms", "encrypt", "--key-id", key, "--plaintext", `fileb://${join(work, "plain.txt")}`]).CiphertextBlob;
  writeFileSync(join(work, "ct.bin"), Buffer.from(blob, "base64"));
  const plain: string = j(["kms", "decrypt", "--ciphertext-blob", `fileb://${join(work, "ct.bin")}`]).Plaintext;
  assert.equal(Buffer.from(plain, "base64").toString(), "lesson-secret");
  cli(["kms", "schedule-key-deletion", "--key-id", key, "--pending-window-in-days", "7"]);
});

test("IAM: an explicit Deny * on a user is enforced by S3, SQS, KMS, EC2, DynamoDB and SSM; the root keys still work", () => {
  const deny = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Deny", Action: "*", Resource: "*" }] });
  const policy: string = j(["iam", "create-policy", "--policy-name", `lesson-deny-${run}`, "--policy-document", deny]).Policy.Arn;
  const user = `lesson-user-${run}`;
  cli(["iam", "create-user", "--user-name", user]);
  const key = j(["iam", "create-access-key", "--user-name", user]).AccessKey as { AccessKeyId: string; SecretAccessKey: string };
  try {
    cli(["iam", "attach-user-policy", "--user-name", user, "--policy-arn", policy]);
    for (const call of [["s3api", "list-buckets"], ["sqs", "list-queues"], ["kms", "list-keys"], ["ec2", "describe-vpcs"], ["dynamodb", "list-tables"], ["ssm", "describe-parameters"]]) {
      assert.throws(() => asUser(key.AccessKeyId, key.SecretAccessKey, call), /AccessDenied|UnauthorizedOperation|not authorized|explicit deny/i, `${call[0]} was not denied`);
    }
    assert.ok(Array.isArray(j(["s3api", "list-buckets"]).Buckets)); // the caller without the policy is not denied
  } finally {
    cli(["iam", "detach-user-policy", "--user-name", user, "--policy-arn", policy]);
    cli(["iam", "delete-access-key", "--user-name", user, "--access-key-id", key.AccessKeyId]);
    cli(["iam", "delete-user", "--user-name", user]);
    cli(["iam", "delete-policy", "--policy-arn", policy]);
  }
});

test("Lambda: real Python runs in a container, twice, with different input", async () => {
  const role = `lesson-role-${run}`, fn = `lesson-fn-${run}`;
  const roleArn: string = j(["iam", "create-role", "--role-name", role, "--assume-role-policy-document",
    JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "lambda.amazonaws.com" }, Action: "sts:AssumeRole" }] })]).Role.Arn;
  writeFileSync(join(work, "h.py"), "def handler(event, context):\n    return {'sum': sum(event.get('nums', []))}\n");
  execFileSync("/usr/bin/zip", ["-q", "-j", join(work, "f.zip"), join(work, "h.py")]);
  try {
    cli(["lambda", "create-function", "--function-name", fn, "--runtime", "python3.12", "--handler", "h.handler", "--role", roleArn, "--zip-file", `fileb://${join(work, "f.zip")}`]);
    for (let i = 0; i < 240 && j(["lambda", "get-function", "--function-name", fn]).Configuration.State !== "Active"; i++) await sleep(500);
    const sum = (nums: number[], out: string): number => {
      cli(["lambda", "invoke", "--function-name", fn, "--cli-binary-format", "raw-in-base64-out", "--payload", JSON.stringify({ nums }), join(work, out)]);
      return JSON.parse(readFileSync(join(work, out), "utf8")).sum;
    };
    assert.equal(sum([1, 2, 3], "o1.json"), 6);
    assert.equal(sum([10, 20, 30], "o2.json"), 60);
  } finally {
    cli(["lambda", "delete-function", "--function-name", fn]);
    cli(["iam", "delete-role", "--role-name", role]);
  }
});

test("EC2: run-instances starts a real Linux container; terminate stops it", async () => {
  const ami: string = j(["ec2", "describe-images"]).Images[0].ImageId;
  const id: string = j(["ec2", "run-instances", "--image-id", ami, "--instance-type", "t3.micro"]).Instances[0].InstanceId;
  try {
    let found = false;
    for (let i = 0; i < 60 && !found; i++) { found = docker(["ps", "-a", "--format", "{{.Names}}"]).split("\n").some((n) => n.includes(id)); if (!found) await sleep(500); }
    assert.ok(found, "no container for the instance in 30 s");
    assert.equal(j(["ec2", "describe-instances", "--instance-ids", id]).Reservations[0].Instances[0].State.Name, "running");
  } finally { cli(["ec2", "terminate-instances", "--instance-ids", id]); }
});

test("ECR: docker push and pull of an image, and the ECR API lists it", () => {
  const repo = `lesson/app-${run}`;
  const uri: string = j(["ecr", "create-repository", "--repository-name", repo]).repository.repositoryUri;
  assert.match(uri, /^localhost:\d+\/000000000000\/us-east-1\/lesson\/app-/); // path style: Docker 29 would take a *.localhost name as HTTPS
  writeFileSync(join(work, "f.txt"), "lesson image");
  const tar = execFileSync("tar", ["-cf", "-", "-C", work, "f.txt"]);
  const target = `${uri}:v1`;
  try {
    docker(["import", "-", "df-lesson-image:v1"], tar);
    docker(["tag", "df-lesson-image:v1", target]);
    docker(["push", target]);
    assert.deepEqual(j(["ecr", "list-images", "--repository-name", repo]).imageIds.map((i: { imageTag: string }) => i.imageTag), ["v1"]);
    docker(["rmi", target]);
    docker(["pull", target]); // it came back from the emulator's registry
  } finally {
    for (const t of [target, "df-lesson-image:v1"]) { try { docker(["rmi", t]); } catch { /* already gone */ } }
    cli(["ecr", "delete-repository", "--repository-name", repo, "--force"]);
  }
});
