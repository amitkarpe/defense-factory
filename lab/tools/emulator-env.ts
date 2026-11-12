// Shared setup of the emulator tests (Goal 21, Issue #127; Floci since Goal 22, Issue #138). Imported FIRST by each emulator-*.test.ts. It stops the run at once, with one line, when no
// emulator is up. Otherwise the REAL bridge/aws.ts runs unedited: a shim `aws` (emulator-aws-shim.sh) is first on PATH, drops `--profile`, and starts the
// real aws in a clean environment that holds only the emulator's endpoint and keys. The account on file is the emulator's fake account.
// An emulator result is never a source for "safe", "no action" or "not ours", and is never lab or Prowler proof. Floci checks IAM (enforcement is on), so the IAM tests are real here; they are still not proof for AWS.

import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const TOOLS = resolve(import.meta.dirname);
const up = (() => { try { execFileSync(join(TOOLS, "emulator.sh"), ["env"], { stdio: "pipe" }); return true; } catch { return false; } })();
if (!up) {
  console.log("SKIP: no emulator is up (lab/tools/emulator.sh up). The emulator tests did not run.");
  process.exit(0);
}

// The shim comes first on PATH; the real aws is named for it. Both are set BEFORE the bridge is loaded.
const real = execFileSync("/bin/sh", ["-c", "command -v aws"], { encoding: "utf8" }).trim();
const work = mkdtempSync(join(tmpdir(), "df-emulator-"));
const shimDir = join(work, "bin");
mkdirSync(shimDir);
writeFileSync(join(shimDir, "aws"), `#!/bin/sh\nexec "${join(TOOLS, "emulator-aws-shim.sh")}" "$@"\n`);
chmodSync(join(shimDir, "aws"), 0o755);
writeFileSync(join(work, "account"), "000000000000\n");
for (const k of ["BASH_ENV", "ENV", "AWS_PROFILE", "AWS_DEFAULT_PROFILE", "AWS_REGION", "AWS_DEFAULT_REGION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"]) delete process.env[k];
process.env.DF_REAL_AWS = real;
process.env.DF_LAB_ACCOUNT_FILE = join(work, "account");
process.env.DF_BRIDGE_ROLE = "off";
process.env.DF_LAB_NAME ??= "main";
process.env.PATH = `${shimDir}:${process.env.PATH}`;

export const bridge = await import("../../bridge/aws.ts");
export const { LAB } = await import("../../bridge/lab.ts");
export const { sampleBucketPrefix, PROJECT } = await import("../../app/src/core/labname.ts");

/** Direct calls through the shim, as the test's own eyes: they do not go through the bridge's code. */
export const cli = (args: string[]): string => execFileSync("aws", [...args, "--output", "json", "--no-cli-pager"], { encoding: "utf8", env: process.env, stdio: "pipe" });

/** A call as another (fake) key pair of the emulator, in a clean environment: for the IAM tests. The endpoint is the emulator's own. */
export const asUser = (keyId: string, secret: string, args: string[]): string => {
  const e = Object.fromEntries(execFileSync(join(TOOLS, "emulator.sh"), ["env"], { encoding: "utf8" }).split("\n").filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  if (!String(e.AWS_ENDPOINT_URL).startsWith("http://127.0.0.1:")) throw new Error("the endpoint is not the local emulator");
  return execFileSync(real, [...args, "--output", "json", "--no-cli-pager"], {
    encoding: "utf8", stdio: "pipe",
    env: { HOME: "/nonexistent", PATH: "/usr/bin:/bin", AWS_CONFIG_FILE: "/dev/null", AWS_SHARED_CREDENTIALS_FILE: "/dev/null", ...e, AWS_ACCESS_KEY_ID: keyId, AWS_SECRET_ACCESS_KEY: secret },
  });
};

// The caller must be the emulator's fake account. Anything else stops the whole run before a test sends one call.
try {
  const who = JSON.parse(cli(["sts", "get-caller-identity"])).Account;
  if (who !== "000000000000") throw new Error(`the caller account is not the emulator's (${who})`);
} catch (e) {
  console.error(`STOP: ${(e as Error).message}. The emulator tests did not run.`);
  process.exit(1);
}
