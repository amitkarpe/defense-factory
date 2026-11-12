// Goal 34 (Issue #165, FUTURE row 37): the bridge starts the program named in DF_AWS_COMMAND (default `aws`), so the emulator tests need no PATH shim.
// A fake program stands in; no AWS call. The environment is set before the bridge is loaded.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "df-awscmd-"));
const fake = join(dir, "fake-aws"), log = join(dir, "args.log");
writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\necho '{"Account":"000000000000"}'\n`);
chmodSync(fake, 0o755);
process.env.DF_AWS_COMMAND = fake;
process.env.DF_BRIDGE_ROLE = "off"; // no role lookup: the lab profile is named on the call
process.env.DF_LAB_PROFILE = "testprofile";
const { aws } = await import("../../../bridge/aws.ts");
const { awsCommand } = await import("../../../bridge/identity.ts");

test("aws() starts the program named in DF_AWS_COMMAND, with the profile, the region and the JSON switches, and reads its JSON", async () => {
  assert.equal(awsCommand(), fake);
  const out = await aws<{ Account: string }>(["sts", "get-caller-identity"]);
  assert.deepEqual(out, { Account: "000000000000" });
  assert.equal(readFileSync(log, "utf8").trim(), "sts get-caller-identity --profile testprofile --region ap-southeast-1 --output json --no-cli-pager");
});

test("awsCommand: aws when the value is empty or not set (read at each call)", () => {
  process.env.DF_AWS_COMMAND = "";
  assert.equal(awsCommand(), "aws");
  delete process.env.DF_AWS_COMMAND;
  assert.equal(awsCommand(), "aws");
  process.env.DF_AWS_COMMAND = fake;
});
