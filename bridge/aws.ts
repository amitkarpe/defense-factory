// Every AWS call the bridge can make is in this file. Reads, and the fixed
// Systems Manager commands that the lab stack defines: update, check, undo one update,
// and "scan again now"; and the AWS patch document with three fixed parameters. There is no general
// "run this command" path, for the page or for the AI agent.

import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import type { Severity } from "../app/src/core/advisory.ts";
import type { Finding, Installed, LabServer } from "../app/src/core/lab.ts";
import { PATCH_DOCUMENT, patchParameters, type RawPatch, type RawPatchState } from "../app/src/core/patching.ts";

export const PROFILE = process.env.DF_LAB_PROFILE ?? "amit";
export const REGION = "ap-southeast-1";
const ACCOUNT_FILE = process.env.DF_LAB_ACCOUNT_FILE ?? `${homedir()}/.config/defense-factory/lab-account`;
const PROJECT = "defense-factory";
export const UPDATE_DOCUMENT = "defense-factory-update-packages";
export const CHECK_DOCUMENT = "defense-factory-check-packages";
export const UNDO_DOCUMENT = "defense-factory-undo-update";

/** Removes account numbers and resource identifiers from text before it can reach the page or a log. */
export function clean(text: string): string {
  return text.replace(/arn:aws[^\s"']*/g, "(resource)").replace(/\b\d{12}\b/g, "(account)")
    .replace(/\b(i|ami|sg|subnet|vpc|lt|vol|eni)-[0-9a-f]{8,17}\b/g, "($1)").replace(/\s+/g, " ").trim().slice(0, 300);
}

export function aws<T>(args: string[], timeoutMs = 60_000): Promise<T> {
  return new Promise((resolve, reject) => {
    execFile("aws", [...args, "--profile", PROFILE, "--region", REGION, "--output", "json", "--no-cli-pager"],
      { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) return reject(new Error(clean(String(stderr) || err.message)));
        try { resolve((stdout.trim() ? JSON.parse(stdout) : null) as T); } catch { reject(new Error("AWS gave an answer that could not be read.")); }
      });
  });
}

let accountOkUntil = 0;
/** Refuses to continue anywhere except the one personal lab account. The number lives outside Git. */
export async function checkAccount(force = false): Promise<void> {
  if (!force && Date.now() < accountOkUntil) return;
  let expected: string;
  try { expected = (await readFile(ACCOUNT_FILE, "utf8")).trim(); } catch { throw new Error("No expected lab account on file. Nothing was run."); }
  const actual = await aws<string>(["sts", "get-caller-identity", "--query", "Account"]);
  if (!expected || actual !== expected) throw new Error("This is not the personal lab account. Nothing was run.");
  accountOkUntil = Date.now() + 5 * 60_000;
}

export interface Instance { name: string; id: string; launched: string }

/** Running servers that this project made. Names are safe to show; identifiers stay in the bridge. */
export async function instances(): Promise<Instance[]> {
  await checkAccount();
  const rows = await aws<[string | null, string, string][]>(["ec2", "describe-instances",
    "--filters", `Name=tag:project,Values=${PROJECT}`, "Name=instance-state-name,Values=running",
    "--query", "Reservations[].Instances[].[Tags[?Key==`Name`]|[0].Value,InstanceId,LaunchTime]"]);
  const seen = new Set<string>();
  return (rows ?? []).filter(([name]) => !!name && name.startsWith(PROJECT) && !seen.has(name) && !!seen.add(name))
    .map(([name, id, launched]) => ({ name: name as string, id, launched })).sort((a, b) => a.name.localeCompare(b.name));
}

const eq = (values: string[]) => values.map((value) => ({ comparison: "EQUALS", value }));

export async function labServers(list: Instance[]): Promise<LabServer[]> {
  if (!list.length) return [];
  const ids = list.map((i) => i.id);
  const [ping, counts, coverage] = await Promise.all([
    aws<[string, string][]>(["ssm", "describe-instance-information", "--filters", `Key=InstanceIds,Values=${ids.join(",")}`,
      "--query", "InstanceInformationList[].[InstanceId,PingStatus]"]).catch(() => []),
    aws<[string, number][]>(["inspector2", "list-finding-aggregations", "--aggregation-type", "AWS_EC2_INSTANCE",
      "--aggregation-request", JSON.stringify({ ec2InstanceAggregation: { instanceIds: eq(ids) } }),
      "--query", "responses[].[ec2InstanceAggregation.instanceId,ec2InstanceAggregation.severityCounts.all]"]).catch(() => []),
    aws<[string, string][]>(["inspector2", "list-coverage", "--filter-criteria", JSON.stringify({ resourceId: eq(ids) }),
      "--query", "coveredResources[].[resourceId,scanStatus.statusCode]"]).catch(() => []),
  ]);
  const online = new Map(ping ?? []), found = new Map(counts ?? []), scan = new Map(coverage ?? []);
  return list.map((i) => ({ name: i.name, launched: i.launched, online: online.get(i.id) === "Online",
    scanned: scan.get(i.id) === "ACTIVE", findings: found.get(i.id) ?? 0 }));
}

type Row = [string, string, string, [string, number, string, string, string | null][] | null];
const SEVERITY: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low" };

/** Active scanner findings for these CVE numbers on these servers. */
export async function findingsFor(cves: string[], list: Instance[]): Promise<Finding[]> {
  if (!cves.length || !list.length) return [];
  const nameOf = new Map(list.map((i) => [i.id, i.name]));
  const chunks: string[][] = [];
  for (let i = 0; i < cves.length; i += 10) chunks.push(cves.slice(i, i + 10));
  const out: Finding[] = [];
  // A few requests at a time: enough for a file of 500 rows, gentle on the lab account.
  for (let i = 0; i < chunks.length; i += 4) {
    const answers = await Promise.all(chunks.slice(i, i + 4).map((chunk) => aws<Row[]>(["inspector2", "list-findings",
      "--filter-criteria", JSON.stringify({ vulnerabilityId: eq(chunk), resourceId: eq(list.map((x) => x.id)), findingStatus: eq(["ACTIVE"]) }),
      "--query", "findings[].[resources[0].id,packageVulnerabilityDetails.vulnerabilityId,severity,packageVulnerabilityDetails.vulnerablePackages[].[name,epoch,version,release,fixedInVersion]]"])));
    for (const [id, cve, severity, pkgs] of answers.flat()) {
      const server = nameOf.get(id);
      if (!server || !cve) continue;
      out.push({ server, cve, severity: SEVERITY[severity] ?? "unknown",
        packages: (pkgs ?? []).filter((p) => p[4] && /^[\d:]/.test(p[4]) && p[3])
          .map(([name, epoch, version, release, fixed]) => ({ name, installed: `${epoch ?? 0}:${version}-${release}`, fixed: fixed as string })) });
    }
  }
  return out;
}

export type SendStatus = "Success" | "Failed" | "NotSent" | "Unknown";
/** `output` is what the server printed. `error` is a short, cleaned reason when the command did not succeed. */
export interface SendResult { status: SendStatus; output: string; error?: string; commandId: string }

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const PACKAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,80}$/;

let sent = 0;
/** How many commands this bridge has sent, or tried to send, to servers since it started. Every command goes through `send`. */
export const commandsSent = () => sent;

/** Sends one fixed document to one server and waits for the answer. `steps`: the document has more than one step, so the answer is read per server, not per step. */
async function send(document: string, instanceId: string, parameters: Record<string, string[]>, waitMs: number, comment: string, steps = false): Promise<SendResult> {
  await checkAccount();
  sent += 1;
  let commandId: string;
  try {
    commandId = await aws<string>(["ssm", "send-command", "--document-name", document, "--instance-ids", instanceId,
      "--parameters", JSON.stringify(parameters), "--comment", comment.slice(0, 100), "--query", "Command.CommandId"]);
  } catch (e) {
    const text = (e as Error).message;
    // A clear refusal from AWS means nothing was sent. Anything else (a timeout, a dropped connection) is unknown.
    const refused = /InvalidParameters|InvalidDocument|InvalidInstanceId|AccessDenied|UnsupportedPlatformType|ValidationException|ExpiredToken/.test(text);
    return { status: refused ? "NotSent" : "Unknown", output: "", error: text, commandId: "" };
  }
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    await sleep(2000);
    let answer: [string, string, string] | null = null;
    try {
      answer = steps
        ? await aws<[string, string, string] | null>(["ssm", "list-command-invocations", "--command-id", commandId, "--instance-id", instanceId,
          "--query", "CommandInvocations[0].[Status,StatusDetails,StatusDetails]"], 20_000)
        : await aws<[string, string, string]>(["ssm", "get-command-invocation", "--command-id", commandId, "--instance-id", instanceId,
          "--query", "[Status,StandardOutputContent,StandardErrorContent]"], 20_000);
    } catch { continue; } // not registered yet, or a brief network error: ask again
    if (!answer) continue;
    const [status, stdout, stderr] = answer;
    if (status === "Success") return { status: "Success", output: stdout, commandId };
    // The server's own output is kept: it says what was installed before the fix stopped.
    if (["Failed", "Cancelled", "TimedOut", "Cancelling"].includes(status)) return { status: status === "Failed" ? "Failed" : "Unknown", output: stdout, error: clean(stderr || stdout), commandId };
  }
  return { status: "Unknown", output: "", error: "No answer in time.", commandId };
}

/**
 * Runs the update or the check document on one server and waits for the answer.
 * "NotSent" means AWS refused the request, so nothing ran. "Unknown" means we
 * cannot tell; the caller must not send the same write again.
 */
export async function runDocument(document: typeof UPDATE_DOCUMENT | typeof CHECK_DOCUMENT, instanceId: string,
  packages: string[], restart: boolean, waitMs: number, comment: string): Promise<SendResult> {
  if (!packages.length || packages.length > 40 || !packages.every((p) => PACKAGE_NAME.test(p))) return { status: "NotSent", output: "", error: "A package name was not valid.", commandId: "" };
  const parameters: Record<string, string[]> = { Packages: [packages.join(" ")] };
  if (document === UPDATE_DOCUMENT) parameters.Restart = [restart ? "yes" : "no"];
  return send(document, instanceId, parameters, waitMs, comment);
}

/** Takes back one update on one server, named by the number the server gave it. Same rules as any write: sent once. */
export async function undoUpdate(instanceId: string, transaction: number, waitMs: number, comment: string): Promise<SendResult> {
  if (!Number.isInteger(transaction) || transaction < 1 || transaction > 999_999) return { status: "NotSent", output: "", error: "The change number was not valid.", commandId: "" };
  return send(UNDO_DOCUMENT, instanceId, { Transaction: [String(transaction)] }, waitMs, comment);
}

/** Reads the answer of the update document: versions before, versions after, and the server's number for the change. */
export function parseUpdate(output: string): { was: Map<string, string[]>; now: Map<string, string[]>; transaction?: number } {
  const was = new Map<string, string[]>(), now = new Map<string, string[]>();
  let transaction: number | undefined;
  for (const line of output.split("\n")) {
    const p = /^(was|pkg) (\S+) (\S+)$/.exec(line);
    if (p) { const m = p[1] === "was" ? was : now; m.set(p[2], [...(m.get(p[2]) ?? []), p[3]]); continue; }
    const t = /^transaction (\d{1,6})$/.exec(line);
    if (t) transaction = Number(t[1]);
  }
  return { was, now, transaction };
}

export const SCAN_DOCUMENT = "defense-factory-scan-now";

/**
 * Asks the Amazon Inspector scanner on one of our own servers to look again now. Amazon Inspector
 * installs that scanner on the server and runs it at start-up and then every three hours. This starts
 * the same run once, right after a fix, so the scanner agrees in minutes and not hours.
 * It changes no package and no setting. It is sent at most once per server per run. If it fails,
 * the normal wait for the scanner applies; it is never sent again.
 */
export async function scanNow(instanceId: string, comment: string): Promise<{ asked: boolean; commandId: string; why: string }> {
  try {
    await checkAccount();
    // Only a running server that carries this project's tag. Checked again here, right before the send.
    if (!(await instances()).some((i) => i.id === instanceId)) return { asked: false, commandId: "", why: "This is not a running server of this project." };
    sent += 1;
    const commandId = await aws<string>(["ssm", "send-command", "--document-name", SCAN_DOCUMENT, "--instance-ids", instanceId,
      "--comment", comment.slice(0, 100), "--query", "Command.CommandId"]);
    return { asked: true, commandId, why: "" };
  } catch (e) { return { asked: false, commandId: "", why: (e as Error).message }; }
}

/** Reads the answer of the check document. */
export function parseCheck(output: string): Installed {
  const packages = new Map<string, string[]>();
  const provided = new Map<string, string[]>();
  let kernel = "";
  for (const line of output.split("\n")) {
    const k = /^running-kernel (\S+)/.exec(line);
    if (k) { kernel = k[1].replace(/\.(x86_64|aarch64)$/, ""); continue; }
    const p = /^pkg (\S+) (\S+)$/.exec(line);
    if (p) packages.set(p[1], [...(packages.get(p[1]) ?? []), p[2]]);
    const h = /^has (\S+) (\S+) (\S+)$/.exec(line);
    if (h) provided.set(h[1], [...(provided.get(h[1]) ?? []), h[3]]);
  }
  return { kernel, packages, provided };
}

/**
 * Routine patching (Goal 6). Runs the AWS document AWS-RunPatchBaseline on one of our own servers and waits.
 * Only three parameters go out, and all three are fixed here: scan or install, the snapshot id, restart or not.
 * A scan changes nothing on the server. An install is a write: it is sent once and never again.
 */
export async function runPatchBaseline(instanceId: string, operation: "Scan" | "Install", snapshot: string, restart: boolean, waitMs: number, comment: string): Promise<SendResult> {
  let parameters: Record<string, string[]>;
  try { parameters = patchParameters(operation, snapshot, restart); } catch (e) { return { status: "NotSent", output: "", error: (e as Error).message, commandId: "" }; }
  // Only a running server that carries this project's tag. Checked again here, right before the send.
  try { if (!(await instances()).some((i) => i.id === instanceId)) return { status: "NotSent", output: "", error: "This is not a running server of this project.", commandId: "" }; }
  catch (e) { return { status: "NotSent", output: "", error: (e as Error).message, commandId: "" }; }
  return send(PATCH_DOCUMENT, instanceId, parameters, waitMs, comment, true);
}

/** What Patch Manager knows about each of these servers, by server name. Read-only. */
export async function patchStates(list: Instance[]): Promise<Map<string, RawPatchState>> {
  if (!list.length) return new Map();
  const rows = await aws<(RawPatchState & { InstanceId: string })[]>(["ssm", "describe-instance-patch-states", "--instance-ids", ...list.map((i) => i.id), "--query", "InstancePatchStates"]);
  const nameOf = new Map(list.map((i) => [i.id, i.name]));
  return new Map((rows ?? []).filter((r) => nameOf.has(r.InstanceId)).map((r) => [nameOf.get(r.InstanceId) as string, r]));
}

/** The approved patches that each server does not have, by server name. Read-only. */
export async function missingPatches(list: Instance[]): Promise<Map<string, RawPatch[]>> {
  const out = new Map<string, RawPatch[]>();
  await Promise.all(list.map(async (i) => {
    out.set(i.name, (await aws<RawPatch[]>(["ssm", "describe-instance-patches", "--instance-id", i.id, "--filters", "Key=State,Values=Missing,Failed",
      "--query", "Patches[].{Title:Title,Classification:Classification,Severity:Severity,State:State,CVEIds:CVEIds}"])) ?? []);
  }));
  return out;
}

export const PATCH_SCHEDULE = "defense-factory-weekly-patch-scan";
export interface PatchSchedule { expression: string; lastRun?: string; status?: string }
/** The weekly scan that this project's stack owns, when the stack has one. Read-only. */
export async function patchSchedule(): Promise<PatchSchedule | null> {
  const row = await aws<[string, string | null, string | null, string | null] | null>(["ssm", "list-associations",
    "--association-filter-list", `key=AssociationName,value=${PATCH_SCHEDULE}`,
    "--query", "Associations[0].[Name,ScheduleExpression,LastExecutionDate,Overview.Status]"]).catch(() => null);
  if (!row || row[0] !== PATCH_DOCUMENT || !row[1]) return null;
  return { expression: row[1], ...(row[2] ? { lastRun: row[2] } : {}), ...(row[3] ? { status: row[3] } : {}) };
}
