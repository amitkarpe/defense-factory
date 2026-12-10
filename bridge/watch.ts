// Goal AE (#626): reads the servers this product did not set up, with a role that can only read (lab/watch.yaml).
// There is no fallback: without that role nothing is read, and the bridge's own role is never used here.
// This file sends no command and changes nothing.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { PROJECT } from "../app/src/core/labname.ts";
import { watchedServer, type Seen, type Watched } from "../app/src/core/watch.ts";
import { clean } from "./aws.ts";
import { ACCOUNT_FILE, PROFILE, REGION, awsCommand, sessionNow } from "./identity.ts";

export const WATCH_ROLE = "defense-factory-watch";
const NO_ROLE = "The read-only role for watched servers could not be taken (lab/watch.sh up makes it). Nothing was read.";
/** The most servers one reading covers. More than this is said, never silently cut. */
const MOST = 50;

function run(args: string[], env: NodeJS.ProcessEnv): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(awsCommand(), [...args, "--region", REGION, "--output", "json", "--no-cli-pager"], { timeout: 60_000, maxBuffer: 32 * 1024 * 1024, env }, (err, stdout, stderr) => {
      if (err) return reject(new Error(clean(String(stderr) || err.message)));
      try { resolve(stdout.trim() ? JSON.parse(stdout) : null); } catch { reject(new Error("AWS gave an answer that could not be read.")); }
    });
  });
}

/** The environment that works as the read-only role. The keys stay in memory. */
async function watchEnv(): Promise<NodeJS.ProcessEnv> {
  let account: string;
  try { account = (await readFile(ACCOUNT_FILE, "utf8")).trim(); } catch { throw new Error("No expected lab account on file. Nothing was read."); }
  let keys: string[];
  try {
    keys = await run(["sts", "assume-role", "--role-arn", `arn:aws:iam::${account}:role/${WATCH_ROLE}`, "--role-session-name", sessionNow(), "--duration-seconds", "900",
      "--query", "Credentials.[AccessKeyId,SecretAccessKey,SessionToken]", "--profile", PROFILE], process.env) as string[];
  } catch { throw new Error(NO_ROLE); }
  const env: NodeJS.ProcessEnv = { ...process.env, AWS_ACCESS_KEY_ID: keys[0], AWS_SECRET_ACCESS_KEY: keys[1], AWS_SESSION_TOKEN: keys[2] };
  delete env.AWS_PROFILE;
  delete env.AWS_DEFAULT_PROFILE;
  return env;
}

/** Every server of the Region that does not carry this product's own project tag, with what Patch Manager says about it. */
export async function watchedNow(): Promise<Watched & { note: string }> {
  const env = await watchEnv();
  const rows = (await run(["ec2", "describe-instances", "--filters", "Name=instance-state-name,Values=pending,running,stopping,stopped",
    "--query", "Reservations[].Instances[].[InstanceId,State.Name,Tags[?Key==`Name`]|[0].Value,Tags[?Key==`project`]|[0].Value]"], env) ?? []) as [string, string, string | null, string | null][];
  const outside = rows.filter(([, , , project]) => project !== PROJECT);
  const some = outside.slice(0, MOST);
  const ids = some.map(([id]) => id);
  const info = new Map<string, { ping: string; platform: string }>();
  const scans = new Map<string, { at: string }>();
  if (ids.length) {
    const managed = (await run(["ssm", "describe-instance-information", "--query", "InstanceInformationList[].[InstanceId,PingStatus,PlatformName,PlatformVersion]"], env) ?? []) as [string, string, string | null, string | null][];
    for (const [id, ping, platform, version] of managed) info.set(id, { ping, platform: `${platform ?? "not known"} ${version ?? ""}`.trim() });
    const states = (await run(["ssm", "describe-instance-patch-states", "--instance-ids", ...ids, "--query", "InstancePatchStates[].[InstanceId,OperationEndTime]"], env) ?? []) as [string, string][];
    for (const [id, at] of states) scans.set(id, { at });
  }
  const servers = [];
  const seenNames = new Set<string>();
  for (const [id, power, tag] of some) {
    // A name is for people. Two servers with one name, or none, are told apart by a number, never by the identifier.
    const plain = clean(tag ?? "").trim().slice(0, 60) || "server without a name";
    let name = plain;
    for (let n = 2; seenNames.has(name); n++) name = `${plain} (${n})`;
    seenNames.add(name);
    const seen: Seen = { name, power, info: info.get(id), scan: scans.get(id) };
    if (seen.scan) {
      try {
        seen.patches = ((await run(["ssm", "describe-instance-patches", "--instance-id", id, "--filters", "Key=State,Values=Missing", "--query", "Patches[].[Title,Severity]"], env) ?? []) as [string, string][])
          .map(([title, severity]) => ({ title, severity }));
      } catch { seen.patches = undefined; }
    }
    servers.push(watchedServer(seen));
  }
  const note = outside.length > MOST ? `${outside.length} servers were found; only the first ${MOST} are shown.` : "";
  return { readAt: new Date().toISOString(), servers: servers.sort((a, b) => a.name.localeCompare(b.name)), note };
}
