// Who the bridge is in AWS (Goal 15). When the lab account has the role `defense-factory-bridge`, the bridge works as that
// role, and the person on the page is the name of the session: AWS's own record (CloudTrail) then shows who started what.
// Without the role the bridge works as the lab profile, as before. The short-lived keys of the role stay in memory:
// they are never written to a file or a log. There is no IAM user and no access key of this project.

import { execFile } from "node:child_process";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { labSession } from "../app/src/core/labname.ts";
import { LAB } from "./lab.ts";

export const PROFILE = process.env.DF_LAB_PROFILE ?? "lab";
/** The program every AWS call starts: `aws` by name, or DF_AWS_COMMAND (the emulator tests name their own wrapper here; no PATH change). Read at each call. */
export const awsCommand = (): string => process.env.DF_AWS_COMMAND || "aws";
export const REGION = "ap-southeast-1";
export const ACCOUNT_FILE = process.env.DF_LAB_ACCOUNT_FILE ?? `${homedir()}/.config/defense-factory/lab-account`;
export const ROLE = "defense-factory-bridge";
/** The session of work that no person started: the bridge's own reads. */
export const OWN_SESSION = labSession("defense-factory-bridge", LAB);
/** Set DF_BRIDGE_ROLE=off to work as the lab profile even when the role exists. */
const USE_ROLE = process.env.DF_BRIDGE_ROLE !== "off";

/** The session name of the request that is being served, and when the request began. Work that a request starts keeps both. */
export const session = new AsyncLocalStorage<{ name: string; began: number }>();
export const sessionNow = (): string => session.getStore()?.name ?? OWN_SESSION;
/** When the request that is being served began. AWS's own record of a log line is looked up from this moment. */
export const beganForLog = (): number | undefined => session.getStore()?.began;

/** A session name that AWS accepts, made from a person's name: "Sample Ops One" -> "Sample-Ops-One". */
export function sessionName(name: string, test: boolean): string {
  const plain = name.normalize("NFKD").replace(/[^A-Za-z0-9 _.-]/g, "").trim().replace(/\s+/g, "-");
  const full = `${test ? "test-agent" : ""}${test && plain ? "-as-" : ""}${plain || (test ? "" : "ops-engineer")}`;
  // Goal 19: the lab is part of the name ("test-agent@worker1"), so AWS's own record of two labs at once never mixes.
  return labSession(full, LAB);
}

interface Keys { id: string; secret: string; token: string; until: number }
const keys = new Map<string, Keys>();
/** "yes": the bridge works as the role. "no": the role is not there (looked at `lookedAt`); the lab profile is used. */
let role: "unknown" | "yes" | "no" = "unknown";
let lookedAt = 0;

function assume(name: string): Promise<Keys> {
  return new Promise((resolve, reject) => {
    void readFile(ACCOUNT_FILE, "utf8").then((account) => {
      execFile(awsCommand(), ["sts", "assume-role", "--role-arn", `arn:aws:iam::${account.trim()}:role/${ROLE}`, "--role-session-name", name, "--duration-seconds", "3600",
        "--query", "Credentials.[AccessKeyId,SecretAccessKey,SessionToken,Expiration]", "--profile", PROFILE, "--region", REGION, "--output", "json", "--no-cli-pager"],
      { timeout: 30_000 }, (err, stdout) => {
        if (err) return reject(new Error("The role could not be taken."));
        try {
          const [id, secret, token, until] = JSON.parse(stdout) as string[];
          resolve({ id, secret, token, until: Date.parse(until) });
        } catch { reject(new Error("The role could not be taken.")); }
      });
    }, () => reject(new Error("No expected lab account on file. Nothing was run.")));
  });
}

/** The keys of the role for the session that is being served, or null when the bridge works as the lab profile. */
async function roleKeys(): Promise<Keys | null> {
  if (!USE_ROLE) return null;
  const name = sessionNow();
  const have = keys.get(name);
  if (have && have.until - Date.now() > 5 * 60_000) return have;
  if (role === "no" && Date.now() - lookedAt < 5 * 60_000) return null;
  try {
    const fresh = await assume(name);
    keys.set(name, fresh);
    role = "yes";
    return fresh;
  } catch (e) {
    // Once the bridge has worked as the role, it never falls back to the lab profile without a word.
    if (role === "yes") throw new Error("The bridge could not take its AWS role again. Nothing was run.");
    if ((e as Error).message.startsWith("No expected")) throw e;
    role = "no";
    lookedAt = Date.now();
    return null;
  }
}

/** How to start an AWS program now: the environment, and whether the lab profile must be named. */
export async function awsEnv(): Promise<{ env: NodeJS.ProcessEnv; profile: boolean }> {
  const k = await roleKeys();
  if (!k) return { env: process.env, profile: true };
  const env: NodeJS.ProcessEnv = { ...process.env, AWS_ACCESS_KEY_ID: k.id, AWS_SECRET_ACCESS_KEY: k.secret, AWS_SESSION_TOKEN: k.token };
  delete env.AWS_PROFILE;
  delete env.AWS_DEFAULT_PROFILE;
  return { env, profile: false };
}

/** The same keys in the form the AWS SDK asks for. Undefined when the bridge works as the lab profile. */
export async function sdkKeys(): Promise<{ accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: Date } | undefined> {
  const k = await roleKeys();
  return k ? { accessKeyId: k.id, secretAccessKey: k.secret, sessionToken: k.token, expiration: new Date(k.until) } : undefined;
}

/** For the log and the page: the role and the session this work runs as, or undefined when it runs as the lab profile. */
export async function identityNow(): Promise<{ role: string; session: string } | undefined> {
  return (await roleKeys()) ? { role: ROLE, session: sessionNow() } : undefined;
}
/** The same, without asking AWS: what is known right now. */
export const sessionForLog = (): string | undefined => (role === "yes" ? sessionNow() : undefined);
