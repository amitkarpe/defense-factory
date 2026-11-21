// Goal E, milestone 4 (#533): the bridge reads what Amazon Inspector says about ONE image with ONE read-only call (`ecr describe-image-scan-findings`).
// An answer is read into an ImageScan; an error (not subscribed, no scan yet) is "could not be scanned", never "no finding". A fake `aws` counts every call.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "df-inspector-"));
const calls = join(root, "aws-calls");
const good = {
  imageScanStatus: { status: "ACTIVE" },
  imageScanFindings: { imageScanCompletedAt: "2026-01-01T00:00:00Z", enhancedFindings: [{ severity: "HIGH", status: "ACTIVE",
    packageVulnerabilityDetails: { vulnerabilityId: "CVE-2026-0001", vulnerablePackages: [{ name: "zlib", version: "1.2", release: "1.amzn2023", epoch: 0, fixedInVersion: "1.3" }] },
    resources: [{ details: { awsEcrContainerImage: { platform: "AMAZON_LINUX_2023" } } }] }] },
};
mkdirSync(join(root, "bin"));
writeFileSync(join(root, "bin", "aws"), `#!/bin/sh
echo "$*" >> "${calls}"
case "$*" in
  *get-caller-identity*) echo '"123456789012"';;
  *"imageDigest=sha256:good"*) echo '${JSON.stringify(good)}';;
  *) echo "An error occurred (SubscriptionRequiredException) when calling the DescribeImageScanFindings operation: not subscribed" >&2; exit 254;;
esac
`);
chmodSync(join(root, "bin", "aws"), 0o755);
writeFileSync(join(root, "account"), "123456789012\n");
Object.assign(process.env, { DF_AWS_COMMAND: join(root, "bin", "aws"), DF_LAB_ACCOUNT_FILE: join(root, "account"), DF_BRIDGE_ROLE: "off", DF_LEDGER_FILE: join(root, "ledger.jsonl"), DF_CONTAINERS_DIR: join(root, "c") });

test("Inspector's answer is read into counts; an error is 'could not be scanned', never 'no finding'; the only call is one read", async () => {
  const { inspectorScan } = await import("../../../bridge/containers.ts");
  const ok = await inspectorScan("a-old", "sha256:good", "2026-01-25T00:00:00Z");
  assert.deepEqual([ok.source, ok.scanned, ok.total, ok.counts.HIGH, ok.os], ["Inspector", true, 1, 1, "Amazon Linux 2023"]);
  const bad = await inspectorScan("b-new", "sha256:other", "2026-01-25T00:00:00Z");
  assert.deepEqual([bad.source, bad.scanned, bad.total], ["Inspector", false, 0]);
  assert.match(bad.error ?? "", /Inspector gave no answer for this image: .*SubscriptionRequired/);
  const made = readFileSync(calls, "utf8").trim().split("\n").filter((l) => !/get-caller-identity/.test(l));
  assert.equal(made.length, 2);
  assert.ok(made.every((l) => l.startsWith("ecr describe-image-scan-findings --repository-name defense-factory-")), made.join("\n"));
});
