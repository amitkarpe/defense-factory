// Every AWS call the bridge can make is in this file. Reads, and the fixed
// Systems Manager commands that the lab stack defines: update, check, undo one update,
// and "scan again now"; the AWS patch document with three fixed parameters; and the monthly image:
// copy one of our servers to an image, set the image of one server in our own stack, delete our own old images.
// Rule checks: three fixed fixes on our own resources. Cost and tidy-up: delete our own unused disk or snapshot.
// There is no general "run this command" path, for the page or for the AI agent.

import type { ClosedFinding } from "../app/src/core/inspector.ts";
import { cveChunks, parseCisaList, parseOss } from "../app/src/core/oss.ts";
import { exposureFromRun, type ServerExposure } from "../app/src/core/exposure.ts";
import { librariesFromRun, type ServerLibraries } from "../app/src/core/libraries.ts";
import { isShieldService, parseShieldRead, restoreParams, type RuleRecord, type ServiceState, type ShieldService } from "../app/src/core/shield.ts";
import { netFactsFrom, type NetFacts, type RawNet } from "../app/src/core/reach.ts";
import { parseHealth, type HealthFacts } from "../app/src/core/batches.ts";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import type { Severity } from "../app/src/core/advisory.ts";
import type { Finding, Installed, LabServer } from "../app/src/core/lab.ts";
import { PATCH_DOCUMENT, patchParameters, type RawPatch, type RawPatchState } from "../app/src/core/patching.ts";
import { IMAGE_NAME, LISTED_IMAGE_NAME } from "../app/src/core/images.ts";
import { clean } from "../app/src/core/reader.ts";
import type { RawCosts } from "../app/src/core/costs.ts";
import { readScan, toDynamo, type TeamItem } from "../app/src/core/team.ts";

import { documentName, FLEET_LETTERS, ownStackFilter, ownTagFilters, ownTagQuery, PROJECT, sampleBucketPrefix, type ServerLetter } from "../app/src/core/labname.ts";
import { ACCOUNT_FILE, PROFILE, REGION, awsCommand, awsEnv } from "./identity.ts";
import { LAB } from "./lab.ts";
export { PROFILE, REGION };
// Goal 19: every name below is this lab's own (DF_LAB_NAME). Another lab's stack, servers and commands are never used here.
export const UPDATE_DOCUMENT = documentName(LAB, "update-packages");
export const CHECK_DOCUMENT = documentName(LAB, "check-packages");
export const UNDO_DOCUMENT = documentName(LAB, "undo-update");
export const OSS_DOCUMENT = documentName(LAB, "scan-oss");
/** Goal J (#561): the read-only command that prints the listening sockets of one server. */
export const LISTENERS_DOCUMENT = documentName(LAB, "listeners");
/** Goal Z (#616): the read-only command that prints the asked CVE numbers found in the libraries of a few app folders. */
export const LIBRARIES_DOCUMENT = documentName(LAB, "libraries");
/** Goal Y (#619): the read-only command that reads one service of the shield list, and the write that stops (or restores) it. */
export const SHIELD_READ_DOCUMENT = documentName(LAB, "shield-read");
export const SHIELD_DOCUMENT = documentName(LAB, "shield-service");
/** "this project's and this lab's", for a `--query` on a resource with Tags. */
const OWN = ownTagQuery(LAB);
/** The tags that a resource made by the bridge carries, so that only this lab (and its janitor) reads or deletes it. */
const LAB_TAGS = { Lab: LAB.name, Owner: LAB.name };
/** The TTL tag of a resource this bridge makes: a review date, DD-MM-YY (the project tagging rule), `days` from now. */
const reviewDate = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString().slice(2, 10).split("-").reverse().join("-");

/** Removes account numbers and resource identifiers from text before it can reach the page or a log (core/reader.ts). */
export { clean };

/** Lab 2 (#475): a lab whose row in lab/labs.json says ai "off" makes no Bedrock or AgentCore call, from any part of the bridge. */
export const AI_OFF = LAB.ai === "off";
export const AI_OFF_WHY = `The AI reader is switched off in this lab (lab/labs.json). Every notice goes to a person.`;

export async function aws<T>(args: string[], timeoutMs = 60_000): Promise<T> {
  // The one gate: the AWS service name is the first word. Every AI call (the CLI lookups here and in agent.ts) passes it.
  if (AI_OFF && /^bedrock/.test(args[0] ?? "")) throw new Error(AI_OFF_WHY);
  // As the bridge role when the lab account has it (Goal 15), else as the lab profile.
  const id = await awsEnv();
  return new Promise((resolve, reject) => {
    execFile(awsCommand(), [...args, ...(id.profile ? ["--profile", PROFILE] : []), "--region", REGION, "--output", "json", "--no-cli-pager"],
      { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: id.env }, (err, stdout, stderr) => {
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

/** `image`: the identifier of the image the server was started from. Like `id`, it stays in the bridge. */
export interface Instance { name: string; id: string; launched: string; image: string }

/** Running servers of this lab's own stack. Names are safe to show; identifiers stay in the bridge. Another lab's servers are never listed. */
export async function instances(): Promise<Instance[]> {
  await checkAccount();
  const rows = await aws<[string | null, string, string, string][]>(["ec2", "describe-instances",
    "--filters", `Name=tag:project,Values=${PROJECT}`, ownStackFilter(LAB), "Name=instance-state-name,Values=running",
    "--query", "Reservations[].Instances[].[Tags[?Key==`Name`]|[0].Value,InstanceId,LaunchTime,ImageId]"]);
  const seen = new Set<string>();
  return (rows ?? []).filter(([name]) => !!name && name.startsWith(`${LAB.stack}-`) && !seen.has(name) && !!seen.add(name))
    .map(([name, id, launched, image]) => ({ name: name as string, id, launched, image })).sort((a, b) => a.name.localeCompare(b.name));
}

const eq = (values: string[]) => values.map((value) => ({ comparison: "EQUALS", value }));

// ---------- which scanner (Goal 29, Issue #167) ----------

export type ScannerKind = "inspector" | "oss";
/** DF_SCANNER: "inspector", "oss" (Trivy, open source), or "auto" (the default): Amazon Inspector when it is on in this account, else Trivy. */
const SCANNER_SETTING = (process.env.DF_SCANNER ?? "auto").toLowerCase();
let scannerKnown: { kind: ScannerKind; until: number } | null = SCANNER_SETTING === "oss" || SCANNER_SETTING === "inspector"
  ? { kind: SCANNER_SETTING, until: Infinity } : null;

/**
 * The scanner in use. "auto" asks Amazon Inspector once (read-only) and remembers the answer for five minutes: a clear "off" or "not subscribed" means Trivy.
 * An answer that cannot be read keeps Amazon Inspector (the way it was before Goal 29), so a bad moment never changes the scanner.
 */
export async function scannerKind(): Promise<ScannerKind> {
  if (scannerKnown && Date.now() < scannerKnown.until) return scannerKnown.kind;
  let kind: ScannerKind = "inspector";
  try {
    const status = await aws<string | null>(["inspector2", "batch-get-account-status", "--query", "accounts[0].resourceState.ec2.status"]);
    if (status && /^(DISABLED|DISABLING|SUSPENDED|SUSPENDING)$/.test(status)) kind = "oss";
  } catch (e) { if (/SubscriptionRequiredException/.test((e as Error).message)) kind = "oss"; }
  scannerKnown = { kind, until: Date.now() + 5 * 60_000 };
  return kind;
}
/** The name of the scanner for the notes that people read. Before the first answer it is Amazon Inspector. */
export const scannerName = (): string => (scannerKnown?.kind === "oss" ? "Trivy (open source)" : "Amazon Inspector");

/** What the last Trivy run counted on each server (all open findings, asked for or not), by instance id. */
const ossTotals = new Map<string, number>();
const ossRunning = new Set<string>();

/** One run at a time on each server: two runs would share Trivy's cache on the server. */
const ossQueue = new Map<string, Promise<unknown>>();

/** One Trivy run on one server for these CVE numbers (at most 200). Throws when the run did not give an answer: that is never "no finding". */
function ossRun(server: Instance, cves: string[], comment: string): Promise<ReturnType<typeof parseOss>> {
  const go = async () => {
    const r = await send(OSS_DOCUMENT, server.id, { Cves: [cves.join(" ")] }, 8 * 60_000, comment);
    if (r.status !== "Success") throw new Error(`The Trivy scan of ${server.name} did not run (${r.status}${r.error ? `: ${clean(r.error).slice(0, 160)}` : ""}).`);
    const scan = parseOss(r.output);
    ossTotals.set(server.id, scan.total);
    return scan;
  };
  const run = (ossQueue.get(server.id) ?? Promise.resolve()).catch(() => undefined).then(go);
  ossQueue.set(server.id, run);
  return run;
}

/** One run at a time on each server, as for Trivy. */
const listenersQueue = new Map<string, Promise<unknown>>();

/**
 * Goal J (#561): where each server listens. Sends ONLY the read-only `listeners` command, once to each server (no retry, no second command).
 * A server whose read failed, was cut or did not parse comes back as "not read" (never as "nothing listens").
 */
export async function listenersNow(list: Instance[]): Promise<ServerExposure[]> {
  return Promise.all(list.map((server) => {
    const go = async (): Promise<ServerExposure> => {
      const r = await send(LISTENERS_DOCUMENT, server.id, {}, 90_000, `defense-factory listeners ${server.name}`);
      return exposureFromRun(server.name, { status: r.status, output: r.output, error: r.error ? clean(r.error) : undefined });
    };
    const run = (listenersQueue.get(server.id) ?? Promise.resolve()).catch(() => undefined).then(go);
    listenersQueue.set(server.id, run);
    return run;
  }));
}

const librariesQueue = new Map<string, Promise<unknown>>();

/**
 * Goal Z (#616): the libraries inside the app folders of each server. Sends ONLY the read-only `libraries` command, once to each server
 * (no retry, no second command). A server whose read failed, was cut or did not parse comes back as "not read", never as "none found".
 */
export async function librariesNow(list: Instance[], cves: string[]): Promise<ServerLibraries[]> {
  return Promise.all(list.map((server) => {
    const go = async (): Promise<ServerLibraries> => {
      // The command itself stops after 150 seconds; the console waits 180. A first run that must fetch Trivy and its database may end as "not read": ask again.
      let r;
      try { r = await send(LIBRARIES_DOCUMENT, server.id, { Cves: [cves.join(" ")] }, 160_000, `defense-factory libraries ${server.name}`); }
      catch (e) { return { name: server.name, read: false as const, message: `Not read: the library read of ${server.name} could not be sent (${clean((e as Error).message).slice(0, 120)}).` }; }
      return librariesFromRun(server.name, { status: r.status, output: r.output, error: r.error ? clean(r.error) : undefined });
    };
    const run = (librariesQueue.get(server.id) ?? Promise.resolve()).catch(() => undefined).then(go);
    librariesQueue.set(server.id, run);
    return run;
  }));
}

/**
 * Goal X (#613): the AWS network rules of these servers: the security groups, the subnet's network access list and route table, and the
 * public address. Describe calls only, nothing is sent to a server. A fact that could not be read is null, never "no rule".
 */
export async function networkNow(list: Instance[]): Promise<Map<string, NetFacts>> {
  const none: NetFacts = { groups: [], rules: null, publicIp: null, route: null, nacl: null };
  const out = new Map<string, NetFacts>();
  await Promise.all(list.map(async (server) => {
    try {
      const rows = await aws<[string | null, string, string, string[]][]>(["ec2", "describe-instances", "--instance-ids", server.id,
        "--query", "Reservations[].Instances[].[PublicIpAddress,SubnetId,VpcId,SecurityGroups[].GroupId]"]);
      const row = rows?.[0];
      if (!row) return void out.set(server.name, none);
      const [publicIp, subnet, vpc, groups] = row;
      const instance = { publicIp, subnet, groups: groups ?? [] };
      const [rules, acls, routes] = await Promise.all([
        instance.groups.length ? aws<RawNet["rules"]>(["ec2", "describe-security-group-rules", "--filters", `Name=group-id,Values=${instance.groups.join(",")}`]).catch(() => null) : null,
        aws<RawNet["acls"]>(["ec2", "describe-network-acls", "--filters", `Name=association.subnet-id,Values=${subnet}`]).catch(() => null),
        aws<RawNet["routes"]>(["ec2", "describe-route-tables", "--filters", `Name=vpc-id,Values=${vpc}`]).catch(() => null),
      ]);
      out.set(server.name, netFactsFrom({ instance, rules, acls, routes }));
    } catch { out.set(server.name, none); }
  }));
  return out;
}

/** Trivy findings for these CVE numbers on these servers. Every call scans again, so the answer is the state of the server now. */
async function ossFindingsFor(cves: string[], list: Instance[]): Promise<Finding[]> {
  const chunks = cveChunks(cves);
  const runs = await Promise.all(list.flatMap((server) => (chunks.length ? chunks : [[]]).map(async (chunk, n) => {
    const scan = await ossRun(server, chunk, `defense-factory trivy ${server.name} ${n + 1}`);
    return scan.rows.map((row): Finding => ({ ...row, server: server.name }));
  })));
  return runs.flat();
}

export async function labServers(list: Instance[]): Promise<LabServer[]> {
  if (!list.length) return [];
  const ids = list.map((i) => i.id);
  if (await scannerKind() === "oss") {
    const ping = await aws<[string, string][]>(["ssm", "describe-instance-information", "--filters", `Key=InstanceIds,Values=${ids.join(",")}`,
      "--query", "InstanceInformationList[].[InstanceId,PingStatus]"]).catch(() => []);
    const online = new Map(ping ?? []);
    // Trivy looks when it is asked. The first look at an online server starts here, once, in the background; "scanner still starting" shows until it ends.
    for (const i of list) {
      if (online.get(i.id) !== "Online" || ossTotals.has(i.id) || ossRunning.has(i.id)) continue;
      ossRunning.add(i.id);
      ossRun(i, [], `defense-factory trivy ${i.name} first look`).catch(() => undefined).finally(() => ossRunning.delete(i.id));
    }
    return list.map((i) => ({ name: i.name, launched: i.launched, online: online.get(i.id) === "Online", scanned: ossTotals.has(i.id), findings: ossTotals.get(i.id) ?? 0 }));
  }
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
  if (await scannerKind() === "oss") return ossFindingsFor(cves, list);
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

/**
 * Findings that Amazon Inspector CLOSED for these CVE numbers on these servers (read-only, the same call as `findingsFor` with another status).
 * A closed finding keeps the fixed version of the package, so it is a source of that version after every server is patched. Any failure: no rows, no source.
 */
export async function closedFindingsFor(cves: string[], list: Instance[]): Promise<ClosedFinding[]> {
  if (!cves.length || !list.length) return [];
  if (await scannerKind() === "oss") return []; // Trivy keeps no closed findings: ALAS and the version read back from the server are the other sources.
  const known = new Set(list.map((i) => i.id));
  const out: ClosedFinding[] = [];
  for (let i = 0; i < cves.length; i += 10) {
    const rows = await aws<[string, string, string, [string, string | null][] | null][]>(["inspector2", "list-findings",
      "--filter-criteria", JSON.stringify({ vulnerabilityId: eq(cves.slice(i, i + 10)), resourceId: eq(list.map((x) => x.id)), findingStatus: eq(["CLOSED"]) }),
      "--max-results", "100",
      "--query", "findings[].[resources[0].id,packageVulnerabilityDetails.vulnerabilityId,updatedAt,packageVulnerabilityDetails.vulnerablePackages[].[name,fixedInVersion]]"]);
    for (const [id, cve, updatedAt, pkgs] of rows ?? []) {
      if (!known.has(id) || !cve) continue;
      out.push({ cve, updatedAt: String(updatedAt), packages: (pkgs ?? []).filter((p) => p[1]).map(([name, fixed]) => ({ name, fixed: fixed as string })) });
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

export const HEALTH_DOCUMENT = documentName(LAB, "health");

/** The health check of one server (Goal 17): does it answer, and which services are in a failed state. Reads only. */
export async function healthOf(instanceId: string, comment: string): Promise<HealthFacts> {
  try {
    const r = await send(HEALTH_DOCUMENT, instanceId, {}, 60_000, comment);
    return r.status === "Success" ? parseHealth(r.output) : { answered: false, state: "", failed: [] };
  } catch { return { answered: false, state: "", failed: [] }; }
}

export const SCAN_DOCUMENT = documentName(LAB, "scan-now");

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
    // Trivy looks every time it is asked (findingsFor), so there is nothing to start: the next look is a new one.
    if (await scannerKind() === "oss") return { asked: true, commandId: "", why: "" };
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

export const PATCH_SCHEDULE = LAB.schedule;
export interface PatchSchedule { expression: string; lastRun?: string; status?: string }
/** The weekly scan that this project's stack owns, when the stack has one. Read-only. */
export async function patchSchedule(): Promise<PatchSchedule | null> {
  const row = await aws<[string, string | null, string | null, string | null] | null>(["ssm", "list-associations",
    "--association-filter-list", `key=AssociationName,value=${PATCH_SCHEDULE}`,
    "--query", "Associations[0].[Name,ScheduleExpression,LastExecutionDate,Overview.Status]"]).catch(() => null);
  if (!row || row[0] !== PATCH_DOCUMENT || !row[1]) return null;
  return { expression: row[1], ...(row[2] ? { lastRun: row[2] } : {}), ...(row[3] ? { status: row[3] } : {}) };
}

// ---------- the monthly image (Goal 7) ----------

export const STACK = LAB.stack;
const IMAGE_PURPOSE = "monthly-image";
const BUILDER_IMAGE = /^defense-factory-image-ib-/;
const refusedByAws = (text: string) => /InvalidParameter|InvalidAMI|InvalidInstanceID|InvalidSnapshot|IncorrectInstanceState|UnauthorizedOperation|AccessDenied|AuthFailure|ValidationError|MissingParameter|ExpiredToken|RequestExpired|InsufficientCapabilities/.test(text);

/** One image that this project made. It carries this project's tags and this project's kind of name. */
export interface OwnImage { id: string; name: string; state: string; createdAt: string; builder: string; installed: number; snapshots: string[] }
interface RawImage { ImageId: string; Name?: string; State?: string; CreationDate?: string; Tags?: { Key: string; Value: string }[]; BlockDeviceMappings?: { Ebs?: { SnapshotId?: string } }[] }

/** The images that this lab made. Read-only. An image of other work, or of another lab, is never in this list. */
export async function ownImages(): Promise<OwnImage[]> {
  await checkAccount();
  const rows = await aws<RawImage[]>(["ec2", "describe-images", "--owners", "self",
    "--filters", ...ownTagFilters(LAB, IMAGE_PURPOSE), "--query", "Images"]);
  return (rows ?? []).filter((r) => LISTED_IMAGE_NAME.test(r.Name ?? "")).map((r) => {
    const tag = (key: string) => r.Tags?.find((t) => t.Key === key)?.Value ?? "";
    return { id: r.ImageId, name: r.Name as string, state: r.State ?? "", createdAt: r.CreationDate ?? "", builder: tag("builder"), installed: Number(tag("patches-installed")) || 0,
      snapshots: (r.BlockDeviceMappings ?? []).map((b) => b.Ebs?.SnapshotId ?? "").filter(Boolean) };
  });
}

/** How many snapshots carry the tags of this project's images. For the read-back after a delete. */
export async function ownImageSnapshots(): Promise<number> {
  return (await aws<number>(["ec2", "describe-snapshots", "--owner-ids", "self", "--filters", ...ownTagFilters(LAB, IMAGE_PURPOSE),
    "--query", "length(Snapshots)"])) ?? 0;
}

/**
 * Copies one of our own running servers to an image (a plain image copy). AWS restarts the server once, so the disk is at rest.
 * The image and its snapshot get this project's tags at creation. Sent once. If the answer is lost, the name tells whether it exists.
 */
export async function createImage(instanceId: string, name: string, builder: string, installed: number): Promise<{ status: SendStatus; error?: string }> {
  if (!IMAGE_NAME.test(name)) return { status: "NotSent", error: "The image name was not valid." };
  try { if (!(await instances()).some((i) => i.id === instanceId && i.name === builder)) return { status: "NotSent", error: "This is not a running server of this project." }; }
  catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  const tags = Object.entries({ Name: name, project: PROJECT, ...LAB_TAGS, owner: "amit", environment: "lab", purpose: IMAGE_PURPOSE, cleanup: "delete", TTL: reviewDate(35), created: name.replace(/^.*-(\d{4})(\d{2})(\d{2})-\d{6}$/, "$1-$2-$3"),
    builder, "patches-installed": String(Math.max(0, Math.floor(installed))) }).map(([k, v]) => `{Key=${k},Value=${v}}`).join(",");
  try {
    await aws<string>(["ec2", "create-image", "--instance-id", instanceId, "--name", name, "--description", "Defense Factory monthly image: a patched lab server.",
      "--tag-specifications", `ResourceType=image,Tags=[${tags}]`, `ResourceType=snapshot,Tags=[${tags}]`, "--query", "ImageId"], 120_000);
    return { status: "Success" };
  } catch (e) {
    const text = (e as Error).message;
    if (refusedByAws(text)) return { status: "NotSent", error: text };
    // The answer was lost. It is not sent again; the name is unique, so a read tells whether the image exists.
    const there = await ownImages().then((list) => list.some((i) => i.name === name), () => false);
    return there ? { status: "Success" } : { status: "Unknown", error: text };
  }
}

export interface StackState { status: string; base: string; images: Record<ServerLetter, string>; keys: string[]; /** The Servers setting of the stack: how many servers it should have (2 when the stack has none). */ servers: number }
/** The lab stack: its state, the base image, and the image setting of each server. Read-only. */
export async function stackState(): Promise<StackState | null> {
  await checkAccount();
  let row: [string, { ParameterKey: string; ParameterValue?: string }[]] | null;
  try { row = await aws<[string, { ParameterKey: string; ParameterValue?: string }[]]>(["cloudformation", "describe-stacks", "--stack-name", STACK, "--query", "Stacks[0].[StackStatus,Parameters]"]); }
  catch (e) { if (/does not exist/.test((e as Error).message)) return null; throw e; }
  if (!row) return null;
  const value = (key: string) => row![1].find((p) => p.ParameterKey === key)?.ParameterValue ?? "";
  return { status: row[0], base: value("ImageId"), images: Object.fromEntries(FLEET_LETTERS.map((l) => [l, value(`Image${l.toUpperCase()}`)])) as Record<ServerLetter, string>, keys: row[1].map((p) => p.ParameterKey), servers: Number(value("Servers")) || 2 };
}

const STACK_AT_REST = ["CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"];
/**
 * The one change the bridge may make to the lab stack: the image of one server (a to h).
 * The value is "" (the base image of the stack) or an available image that this project made. Every other
 * setting keeps its value, and the template is not changed. AWS then starts a new server from that image and removes the old one.
 * "Same": the server is already on it, nothing was sent. "Unknown": we cannot tell; it is not sent again.
 */
export async function setServerImage(letter: ServerLetter, imageId: string): Promise<{ status: "Started" | "Same" | "NotSent" | "Unknown"; error?: string }> {
  let state: StackState | null;
  try {
    await checkAccount(true);
    state = await stackState();
    if (!state) return { status: "NotSent", error: "The lab stack does not exist." };
    if (!STACK_AT_REST.includes(state.status)) return { status: "NotSent", error: "The lab stack is busy with another change." };
    if (imageId !== "" && !(await ownImages()).some((i) => i.id === imageId && i.state === "available")) return { status: "NotSent", error: "This is not an available image of this project." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  const key = `Image${letter.toUpperCase()}`;
  if (!state.keys.includes(key)) return { status: "NotSent", error: "The lab stack is older than this page. Run lab/lab.sh update first." };
  if (state.images[letter] === imageId) return { status: "Same" };
  const parameters = state.keys.map((k) => (k === key ? { ParameterKey: k, ParameterValue: imageId } : { ParameterKey: k, UsePreviousValue: true }));
  sent += 1;
  try {
    await aws<string>(["cloudformation", "update-stack", "--stack-name", STACK, "--use-previous-template", "--parameters", JSON.stringify(parameters), "--query", "StackId"]);
    return { status: "Started" };
  } catch (e) {
    const text = (e as Error).message;
    if (/No updates are to be performed/.test(text)) return { status: "Same" };
    if (refusedByAws(text)) return { status: "NotSent", error: text };
    // The answer was lost. It is not sent again; the stack itself tells whether the change started.
    const now = await stackState().catch(() => null);
    return now && now.images[letter] === imageId ? { status: "Started" } : { status: "Unknown", error: text };
  }
}

/** Waits until the stack is at rest again. "Done": the change is in. "RolledBack": AWS could not do it and put the old state back. */
export async function waitStack(waitMs: number): Promise<"Done" | "RolledBack" | "Unknown"> {
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    await sleep(5000);
    const status = await stackState().then((s) => s?.status ?? "", () => "");
    if (status === "UPDATE_COMPLETE") return "Done";
    if (status === "UPDATE_ROLLBACK_COMPLETE") return "RolledBack";
    if (/FAILED$/.test(status)) return "Unknown";
  }
  return "Unknown";
}

/** The server that the stack holds for this letter now. */
export async function stackServer(letter: ServerLetter): Promise<string> {
  return aws<string>(["cloudformation", "describe-stack-resource", "--stack-name", STACK, "--logical-resource-id", `Server${letter.toUpperCase()}`,
    "--query", "StackResourceDetail.PhysicalResourceId"]);
}

/** True when Systems Manager can reach this server. */
export async function isOnline(instanceId: string): Promise<boolean> {
  const ping = await aws<string | null>(["ssm", "describe-instance-information", "--filters", `Key=InstanceIds,Values=${instanceId}`, "--query", "InstanceInformationList[0].PingStatus"]).catch(() => null);
  return ping === "Online";
}

/**
 * Deletes one image that this project made, and its snapshots. Checked again right here: it carries this project's tags,
 * no server of any kind uses it, and the lab stack does not name it. Each snapshot must carry this project's tags too
 * (an Image Builder image is the exception: Image Builder tags the image only, so its own snapshots go with it).
 */
export async function deleteImage(name: string): Promise<{ deleted: boolean; snapshots: number; error?: string }> {
  let image: OwnImage | undefined;
  try {
    await checkAccount(true);
    image = (await ownImages()).find((i) => i.name === name);
    if (!image) return { deleted: false, snapshots: 0, error: "This is not an image of this project." };
    const users = await aws<number>(["ec2", "describe-instances", "--filters", `Name=image-id,Values=${image.id}`, "Name=instance-state-name,Values=pending,running,stopping,stopped",
      "--query", "length(Reservations[].Instances[])"]);
    const stack = await stackState();
    if (users || (stack && (Object.values(stack.images).includes(image.id) || stack.base === image.id))) return { deleted: false, snapshots: 0, error: "A server uses this image." };
    sent += 1;
    await aws(["ec2", "deregister-image", "--image-id", image.id]);
  } catch (e) { return { deleted: false, snapshots: 0, error: (e as Error).message }; }
  let snapshots = 0;
  try {
    for (const snap of image.snapshots) {
      const ours = await aws<number>(["ec2", "describe-snapshots", "--snapshot-ids", snap, "--query", `length(Snapshots[?${OWN}])`]);
      // Image Builder tags the image it makes, not its snapshots: a snapshot in the mapping of our own Image Builder image is ours too.
      if (!ours && !BUILDER_IMAGE.test(image.name)) continue;
      // Right after the image is gone AWS can still call the snapshot "in use". That is a clear refusal, so asking again is safe.
      for (let tries = 0; tries < 5; tries++) {
        try { await aws(["ec2", "delete-snapshot", "--snapshot-id", snap]); snapshots += 1; break; }
        catch (e) { if (!/InUse/.test((e as Error).message) || tries === 4) throw e; await sleep(4000); }
      }
    }
    return { deleted: true, snapshots };
  } catch (e) { return { deleted: true, snapshots, error: `The image is gone, but a snapshot is not: ${(e as Error).message}` }; }
}

/** The name of the base image of the stack (a public Amazon Linux image). Safe to show. */
const baseNames = new Map<string, string>();
export async function baseImageName(imageId: string): Promise<string> {
  if (!imageId) return "";
  if (!baseNames.has(imageId)) {
    const name = await aws<string | null>(["ec2", "describe-images", "--image-ids", imageId, "--include-deprecated", "--query", "Images[0].Name"]).catch(() => null);
    if (name) baseNames.set(imageId, name);
  }
  return baseNames.get(imageId) ?? "";
}

// ---------- the shield (Goal Y, #619): stop one service of a short list; remove one inbound rule of this project's own group; each can be put back ----------

/** Reads one service of the shield list on one server: the fixed read-only command. Cut or odd answers are refused, never read as "stopped". */
export async function shieldRead(instanceId: string, service: string): Promise<{ ok: true; state: ServiceState; anyPorts: string[] } | { ok: false; message: string }> {
  if (!isShieldService(service)) return { ok: false, message: "This service is not on the shield list." };
  const r = await send(SHIELD_READ_DOCUMENT, instanceId, { Service: [service] }, 60_000, `defense-factory shield read ${service}`);
  if (r.status !== "Success") return { ok: false, message: `The service could not be read (${r.status === "NotSent" ? "the command was refused" : r.status === "Unknown" ? "no clear answer" : "the command failed"}).` };
  return parseShieldRead(r.output);
}

/** The write: stop and disable one service of the list, or put it back as it was. Sent once; "Unknown" is never sent again by the caller. */
export async function shieldService(instanceId: string, service: ShieldService, action: "stop" | "restore", was?: ServiceState): Promise<SendResult> {
  if (!isShieldService(service)) return { status: "NotSent", output: "", error: "This service is not on the shield list.", commandId: "" };
  const parameters: Record<string, string[]> = { Service: [service], Action: [action] };
  if (action === "restore" && was) { const p = restoreParams(was); parameters.WasActive = [p.wasActive]; parameters.WasEnabled = [p.wasEnabled]; }
  return send(SHIELD_DOCUMENT, instanceId, parameters, 90_000, `defense-factory shield ${action} ${service}`);
}

export interface OwnRule { ruleId: string; groupId: string; record: RuleRecord }

/** How many running servers use one security group (a read). A rule of a shared group changes the network of all of them. */
export async function groupUsers(groupId: string): Promise<number> {
  if (!/^sg-[0-9a-f]{8,17}$/.test(groupId)) return 0;
  return (await aws<number>(["ec2", "describe-instances", "--filters", `Name=instance.group-id,Values=${groupId}`, "Name=instance-state-name,Values=pending,running", "--query", "length(Reservations[].Instances[])"])) ?? 0;
}
const CIDR4 = /^(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;

/** The inbound IPv4 rules, of this project's own security groups on one server, that let `port` in. IPv6 and "all protocols" rules are not read. */
export async function ownRulesFor(instanceId: string, proto: "tcp" | "udp", port: number): Promise<OwnRule[]> {
  await checkAccount();
  if (!/^i-[0-9a-f]{8,17}$/.test(instanceId)) return [];
  const groups = (await aws<string[] | null>(["ec2", "describe-instances", "--instance-ids", instanceId, "--query", "Reservations[].Instances[].SecurityGroups[].GroupId"])) ?? [];
  const ids = [...new Set(groups)].filter((g) => /^sg-[0-9a-f]{8,17}$/.test(g));
  if (!ids.length) return [];
  const own = (await aws<[string, string][] | null>(["ec2", "describe-security-groups", "--group-ids", ...ids, "--query", `SecurityGroups[?${OWN}].[GroupId,GroupName]`])) ?? [];
  const out: OwnRule[] = [];
  for (const [groupId, groupName] of own) {
    const rules = (await aws<[string, string, number, number, string, string | null][] | null>(["ec2", "describe-security-group-rules", "--filters", `Name=group-id,Values=${groupId}`,
      "--query", "SecurityGroupRules[?!IsEgress && CidrIpv4!=null].[SecurityGroupRuleId,IpProtocol,FromPort,ToPort,CidrIpv4,Description]"])) ?? [];
    for (const [ruleId, p, from, to, cidr, description] of rules) {
      if (p !== proto || typeof from !== "number" || typeof to !== "number" || from !== port || to !== port || !CIDR4.test(cidr)) continue;
      out.push({ ruleId, groupId, record: { groupName, proto, from, to, cidr, description: description ?? "" } });
    }
  }
  return out;
}

/** The same rule, found again by what was written (group name, protocol, ports, address). Null when it is not there. */
async function findRule(instanceId: string, rec: RuleRecord): Promise<OwnRule | null> {
  const same = (await ownRulesFor(instanceId, rec.proto, rec.from)).filter((r) => r.record.groupName === rec.groupName && r.record.from === rec.from && r.record.to === rec.to && r.record.cidr === rec.cidr);
  return same[0] ?? null;
}
export const ruleThere = async (instanceId: string, rec: RuleRecord): Promise<boolean> => !!(await findRule(instanceId, rec));

/** Removes ONE inbound rule (named by what was written) from a security group that carries this project's tag. Nothing else in the group changes. */
export async function removeOwnRule(instanceId: string, rec: RuleRecord): Promise<{ status: SendStatus; error?: string }> {
  let found: OwnRule | null;
  try { await checkAccount(true); found = await findRule(instanceId, rec); } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  if (!found) return { status: "NotSent", error: "The rule is not there any more." };
  sent += 1;
  try { await aws(["ec2", "revoke-security-group-ingress", "--group-id", found.groupId, "--security-group-rule-ids", found.ruleId]); return { status: "Success" }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) || /InvalidPermission|InvalidGroup|InvalidSecurityGroupRuleId/.test(text) ? "NotSent" : "Unknown", error: text }; }
}

/** The undo of the rule: the same rule, written again as it was (protocol, ports, address, description), in the same project-tagged group. */
export async function restoreOwnRule(instanceId: string, rec: RuleRecord): Promise<{ status: SendStatus; error?: string }> {
  if (!CIDR4.test(rec.cidr) || !["tcp", "udp"].includes(rec.proto) || !Number.isInteger(rec.from) || !Number.isInteger(rec.to)) return { status: "NotSent", error: "The recorded rule is not valid." };
  let groupId: string | undefined;
  try {
    await checkAccount(true);
    const ids = ((await aws<string[] | null>(["ec2", "describe-instances", "--instance-ids", instanceId, "--query", "Reservations[].Instances[].SecurityGroups[].GroupId"])) ?? []).filter((g) => /^sg-[0-9a-f]{8,17}$/.test(g));
    if (!ids.length) return { status: "NotSent", error: "This server has no security group." };
    const own = (await aws<[string, string][] | null>(["ec2", "describe-security-groups", "--group-ids", ...ids, "--query", `SecurityGroups[?${OWN}].[GroupId,GroupName]`])) ?? [];
    groupId = own.find(([, name]) => name === rec.groupName)?.[0];
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  if (!groupId) return { status: "NotSent", error: "The group is not a group of this project on this server any more." };
  sent += 1;
  const permission = [{ IpProtocol: rec.proto, FromPort: rec.from, ToPort: rec.to, IpRanges: [{ CidrIp: rec.cidr, ...(rec.description ? { Description: rec.description } : {}) }] }];
  try { await aws(["ec2", "authorize-security-group-ingress", "--group-id", groupId, "--ip-permissions", JSON.stringify(permission)]); return { status: "Success" }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) || /InvalidPermission|InvalidGroup/.test(text) ? "NotSent" : "Unknown", error: text }; }
}

// ---------- rule checks (Goal 9): three fixed fixes, each on a resource that this project made ----------

/**
 * Removes the inbound rules that are open to the whole internet (0.0.0.0/0 or ::/0) from one security group of this project.
 * The group must carry this project's tag; that is checked right here. The lab servers need no inbound rule at all.
 */
export async function closeInbound(groupId: string): Promise<{ status: SendStatus; removed: number; error?: string }> {
  let rules: string[];
  try {
    await checkAccount(true);
    if (!/^sg-[0-9a-f]{8,17}$/.test(groupId)) return { status: "NotSent", removed: 0, error: "This is not a security group." };
    const ours = await aws<number>(["ec2", "describe-security-groups", "--group-ids", groupId, "--query", `length(SecurityGroups[?${OWN}])`]);
    if (!ours) return { status: "NotSent", removed: 0, error: "This is not a security group of this lab." };
    rules = (await aws<string[]>(["ec2", "describe-security-group-rules", "--filters", `Name=group-id,Values=${groupId}`,
      "--query", "SecurityGroupRules[?!IsEgress && (CidrIpv4=='0.0.0.0/0' || CidrIpv6=='::/0')].SecurityGroupRuleId"])) ?? [];
  } catch (e) { return { status: "NotSent", removed: 0, error: (e as Error).message }; }
  if (!rules.length) return { status: "Success", removed: 0 };
  sent += 1;
  try { await aws(["ec2", "revoke-security-group-ingress", "--group-id", groupId, "--security-group-rule-ids", ...rules]); return { status: "Success", removed: rules.length }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) || /InvalidPermission|InvalidGroup|InvalidSecurityGroupRuleId/.test(text) ? "NotSent" : "Unknown", removed: 0, error: text }; }
}

/** Turns on termination protection for this lab's own stack. The stack must be this lab's and carry this project's tag. Changes nothing else. */
export async function protectStack(name: string): Promise<{ status: SendStatus; error?: string }> {
  try {
    await checkAccount(true);
    if (name !== STACK) return { status: "NotSent", error: "This is not the stack of this lab." };
    const ours = await aws<number>(["cloudformation", "describe-stacks", "--stack-name", name, "--query", `length(Stacks[?Tags[?Key=='project' && Value=='${PROJECT}']])`]);
    if (!ours) return { status: "NotSent", error: "This is not a stack of this project." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  try { await aws(["cloudformation", "update-termination-protection", "--stack-name", name, "--enable-termination-protection"]); return { status: "Success" }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) ? "NotSent" : "Unknown", error: text }; }
}

/** Turns on detailed monitoring for one running server of this project, and waits until AWS shows it as on. */
export async function monitorServer(instanceId: string): Promise<{ status: SendStatus; error?: string }> {
  try { if (!(await instances()).some((i) => i.id === instanceId)) return { status: "NotSent", error: "This is not a running server of this project." }; }
  catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  try { await aws(["ec2", "monitor-instances", "--instance-ids", instanceId]); }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) ? "NotSent" : "Unknown", error: text }; }
  for (let tries = 0; tries < 30; tries++) {
    const state = await aws<string>(["ec2", "describe-instances", "--instance-ids", instanceId, "--query", "Reservations[0].Instances[0].Monitoring.State"]).catch(() => "");
    if (state === "enabled") return { status: "Success" };
    await sleep(3000);
  }
  return { status: "Unknown", error: "AWS did not show detailed monitoring as on in time." };
}

// ---------- S3 buckets (Goal 16): three fixed fixes, each on a sample bucket that this lab made ----------

/**
 * Null when this is a sample bucket of THIS lab; otherwise the reason. Two checks, both made now on the bucket itself: the name is this lab's sample name,
 * and the bucket carries this project's tag and this lab's Lab tag. A bucket of other work in the account (there are many) is never changed.
 */
async function notOurBucket(name: string): Promise<string | null> {
  await checkAccount(true);
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name) || !name.startsWith(sampleBucketPrefix(LAB))) return "This is not a sample bucket of this lab.";
  const tags = await aws<number>(["s3api", "get-bucket-tagging", "--bucket", name, "--query",
    `length(TagSet[?(Key=='project' && Value=='${PROJECT}') || (Key=='Lab' && Value=='${LAB.name}')])`]).catch(() => 0);
  return tags === 2 ? null : "This bucket does not carry this project's tag and this lab's tag.";
}

/** One of the three bucket fixes: the bucket is checked, the call is sent once, and AWS is read again. Only a setting that AWS shows as on is "Success". */
async function fixBucket(name: string, change: () => Promise<unknown>, isOn: () => Promise<boolean>, off: string): Promise<{ status: SendStatus; error?: string }> {
  try { const why = await notOurBucket(name); if (why) return { status: "NotSent", error: why }; }
  catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  try { await change(); }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) || /NoSuchBucket|MalformedPolicy|InvalidBucketState|PolicyAppeared/.test(text) ? "NotSent" : "Unknown", error: text }; }
  for (let tries = 0; tries < 5; tries++) {
    if (await isOn().catch(() => false)) return { status: "Success" };
    await sleep(2000);
  }
  return { status: "Unknown", error: off };
}

export const TLS_POLICY = (bucket: string): string => JSON.stringify({ Version: "2012-10-17", Statement: [{ Sid: "DenyInsecureTransport", Effect: "Deny", Principal: "*", Action: "s3:*",
  Resource: [`arn:aws:s3:::${bucket}`, `arn:aws:s3:::${bucket}/*`], Condition: { Bool: { "aws:SecureTransport": "false" } } }] });

/** The settings as AWS shows them now. These reads are also the second source of the proof (Prowler is the first). */
export async function bucketBlockOn(name: string): Promise<boolean> {
  const c = await aws<Record<string, boolean>>(["s3api", "get-public-access-block", "--bucket", name, "--query", "PublicAccessBlockConfiguration"]);
  return !!c && c.BlockPublicAcls === true && c.IgnorePublicAcls === true && c.BlockPublicPolicy === true && c.RestrictPublicBuckets === true;
}
/** The same JSON with the keys in order, so two policies compare the same however AWS spaces or orders them. */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x as object).sort(([a], [b]) => a.localeCompare(b))) : x));
/** True only when the policy that AWS shows is EXACTLY the one this bridge writes: one statement, nothing added, nothing else (Validation cycle 8, F3). */
export function isOurTlsPolicy(raw: string, name: string): boolean {
  try { return canon(JSON.parse(raw)) === canon(JSON.parse(TLS_POLICY(name))); } catch { return false; }
}
/** Only reads back OUR OWN write (the policy that bucketTls adds). It is not a source for "this bucket is compliant": another bucket's policy is never judged with it. */
export async function bucketTlsOn(name: string): Promise<boolean> {
  return isOurTlsPolicy(await aws<string>(["s3api", "get-bucket-policy", "--bucket", name, "--query", "Policy"]), name);
}
/** True when the bucket has a policy of any kind. A read that fails for another reason throws: that is never read as "no policy". */
export const bucketHasPolicy = (name: string): Promise<boolean> =>
  aws<string | null>(["s3api", "get-bucket-policy", "--bucket", name, "--query", "Policy"]).then(() => true, (e: Error) => { if (/NoSuchBucketPolicy/.test(e.message)) return false; throw e; });
export async function bucketVersioningOn(name: string): Promise<boolean> {
  return (await aws<string | null>(["s3api", "get-bucket-versioning", "--bucket", name, "--query", "Status"])) === "Enabled";
}

export const blockPublic = (name: string) => fixBucket(name,
  () => aws(["s3api", "put-public-access-block", "--bucket", name, "--public-access-block-configuration", "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"]),
  () => bucketBlockOn(name), "AWS did not show Block Public Access as on. It was not tried again.");
export const bucketVersioning = (name: string) => fixBucket(name,
  () => aws(["s3api", "put-bucket-versioning", "--bucket", name, "--versioning-configuration", "Status=Enabled"]),
  () => bucketVersioningOn(name), "AWS did not show versioning as on. It was not tried again.");
/** Adds the TLS-only rule only to a bucket with no policy. A bucket with a policy of its own is left for a person: the bridge does not edit someone's policy. */
export async function bucketTls(name: string): Promise<{ status: SendStatus; error?: string }> {
  const hasPolicy = () => bucketHasPolicy(name);
  try {
    const why = await notOurBucket(name);
    if (why) return { status: "NotSent", error: why };
    if (await hasPolicy()) return { status: "NotSent", error: "This bucket already has a policy. A person looks at it; the bridge does not edit a policy." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  // put-bucket-policy REPLACES a policy, and S3 has no "only if there is none" (TLS_LIMIT). So the check is made again right before the put (the window is a moment, not the whole run).
  // After the put, AWS is read back: Success only when the policy is exactly ours.
  return fixBucket(name, async () => {
    if (await hasPolicy()) throw new Error("PolicyAppeared: a policy appeared on this bucket just before the change. Nothing was sent; a person looks at it.");
    await aws(["s3api", "put-bucket-policy", "--bucket", name, "--policy", TLS_POLICY(name)]);
  }, () => bucketTlsOn(name), "AWS did not show the HTTPS-only rule. It was not tried again.");
}

// ---------- cost and tidy-up (Goal 10): reads, and two fixed deletes for this project's own leftovers ----------

/** What the cost check reads: disks, own snapshots, servers, addresses and own images. Read-only. */
export async function costsRaw(): Promise<RawCosts> {
  await checkAccount();
  const [volumes, snapshots, servers, addresses, images] = await Promise.all([
    aws<RawCosts["volumes"]>(["ec2", "describe-volumes", "--query", "Volumes[].{id:VolumeId,state:State,size:Size,type:VolumeType,created:CreateTime,tags:Tags}"]),
    aws<RawCosts["snapshots"]>(["ec2", "describe-snapshots", "--owner-ids", "self", "--query", "Snapshots[].{id:SnapshotId,size:VolumeSize,start:StartTime,tags:Tags}"]),
    aws<RawCosts["servers"]>(["ec2", "describe-instances", "--filters", "Name=instance-state-name,Values=running,stopped",
      "--query", "Reservations[].Instances[].{id:InstanceId,state:State.Name,launched:LaunchTime,tags:Tags,volumes:BlockDeviceMappings[].Ebs.VolumeId}"]),
    aws<{ id: string; assoc: string | null; tags: RawCosts["addresses"][number]["tags"] }[]>(["ec2", "describe-addresses", "--query", "Addresses[].{id:AllocationId,assoc:AssociationId,tags:Tags}"]),
    aws<RawCosts["images"]>(["ec2", "describe-images", "--owners", "self", "--query", "Images[].{id:ImageId,name:Name,created:CreationDate,snapshots:BlockDeviceMappings[].Ebs.SnapshotId,tags:Tags}"]),
  ]);
  return { volumes: volumes ?? [], snapshots: snapshots ?? [], servers: servers ?? [], addresses: (addresses ?? []).map((a) => ({ id: a.id, associated: !!a.assoc, tags: a.tags })), images: images ?? [] };
}

const OURS = OWN;

/** Deletes one disk of this project that no server uses. Checked right here: it carries this project's tag and it is not attached. */
export async function deleteLeftoverDisk(volumeId: string): Promise<{ status: SendStatus; error?: string }> {
  try {
    await checkAccount(true);
    if (!/^vol-[0-9a-f]{8,17}$/.test(volumeId)) return { status: "NotSent", error: "This is not a disk." };
    const ok = await aws<number>(["ec2", "describe-volumes", "--volume-ids", volumeId, "--query", `length(Volumes[?State=='available' && length(Attachments)==\`0\` && ${OURS}])`]);
    if (!ok) return { status: "NotSent", error: "This is not an unused disk of this lab." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  try { await aws(["ec2", "delete-volume", "--volume-id", volumeId]); return { status: "Success" }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) || /InvalidVolume|VolumeInUse/.test(text) ? "NotSent" : "Unknown", error: text }; }
}

/** Deletes one snapshot of this project that no image uses. Checked right here: it carries this project's tag, and no image names it. */
export async function deleteLeftoverSnapshot(snapshotId: string): Promise<{ status: SendStatus; error?: string }> {
  try {
    await checkAccount(true);
    if (!/^snap-[0-9a-f]{8,17}$/.test(snapshotId)) return { status: "NotSent", error: "This is not a snapshot." };
    const ours = await aws<number>(["ec2", "describe-snapshots", "--owner-ids", "self", "--snapshot-ids", snapshotId, "--query", `length(Snapshots[?${OURS}])`]);
    if (!ours) return { status: "NotSent", error: "This is not a snapshot of this lab." };
    const used = await aws<number>(["ec2", "describe-images", "--owners", "self", "--filters", `Name=block-device-mapping.snapshot-id,Values=${snapshotId}`, "--query", "length(Images)"]);
    if (used) return { status: "NotSent", error: "An image uses this snapshot." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  try { await aws(["ec2", "delete-snapshot", "--snapshot-id", snapshotId]); return { status: "Success" }; }
  catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) ? "NotSent" : "Unknown", error: text }; }
}

// ---------- the snapshot before a fix (Goal 17) ----------

const tagValue = (text: string) => text.replace(/[^A-Za-z0-9 _.:/=+@-]/g, "-").slice(0, 200);
const beforeFix = (run: string) => [...ownTagFilters(LAB, "before-fix"), `Name=tag:run,Values=${tagValue(run)}`];

/**
 * Takes a snapshot of the root disk of one of our own running servers, right before a fix. One call, and no wait:
 * a snapshot holds the disk as it is at the moment of the call. A roll-back can put the server back to it.
 */
export async function snapshotBefore(instanceId: string, server: string, run: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await checkAccount(true);
    if (!(await instances()).some((i) => i.id === instanceId && i.name === server)) return { ok: false, error: "This is not a running server of this project." };
    const [root, disks] = await aws<[string, [string, string | null][]]>(["ec2", "describe-instances", "--instance-ids", instanceId,
      "--query", "Reservations[0].Instances[0].[RootDeviceName,BlockDeviceMappings[].[DeviceName,Ebs.VolumeId]]"]);
    const volume = disks.find(([name]) => name === root)?.[1];
    if (!volume) return { ok: false, error: "The root disk was not found." };
    const tags = Object.entries({ Name: `defense-factory-before-fix-${server}`, project: PROJECT, ...LAB_TAGS, owner: "amit", environment: "lab", purpose: "before-fix", run: tagValue(run), server, TTL: reviewDate(7),
      created: new Date().toISOString().slice(0, 10), cleanup: "delete" }).map(([Key, Value]) => ({ Key, Value }));
    sent += 1;
    await aws(["ec2", "create-snapshot", "--volume-id", volume, "--description", `Defense Factory: ${server} before a fix`,
      "--tag-specifications", JSON.stringify([{ ResourceType: "snapshot", Tags: tags }]), "--query", "SnapshotId"]);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** The before-fix snapshots of one run: which server each one belongs to, and whether it is complete. */
async function snapshotsBefore(run: string): Promise<{ id: string; server: string; state: string }[]> {
  const rows = await aws<[string, string, string | null][]>(["ec2", "describe-snapshots", "--owner-ids", "self", "--filters", ...beforeFix(run),
    "--query", "Snapshots[].[SnapshotId,State,Tags[?Key==`server`]|[0].Value]"]);
  return (rows ?? []).map(([id, state, server]) => ({ id, state, server: server ?? "" }));
}

/** What deleteSnapshotsWith needs, so that a test can give it a fake AWS: the snapshots of the run, a delete, and a sleep. */
export interface SnapshotDeps {
  list: () => Promise<{ id: string; server: string; state: string }[]>;
  remove: (id: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
}

/**
 * Deletes the before-fix snapshots of one run (of one server, or of all), each one only when it is no longer "pending". A snapshot that is
 * deleted while AWS is still copying the disk keeps that disk "deleting" for a long time after its server is gone (about 40 minutes: the
 * try-proof teardown of #469), so the delete waits for "completed" (bounded: 40 reads, 10 s apart, as restoreBefore waits). A snapshot that
 * is still pending after the tries, or whose state can no longer be read, is NOT deleted: it stays for the cost check and for "lab.sh down",
 * which delete the snapshots of a lab. Returns how many deletes were accepted (a read that fails keeps the count of the deletes already made).
 */
export async function deleteSnapshotsWith(deps: SnapshotDeps, server?: string, tries = 40): Promise<number> {
  let n = 0;
  const mine = (all: { id: string; server: string; state: string }[]) => all.filter((x) => !server || x.server === server);
  for (const first of mine(await deps.list())) {
    let state = first.state;
    for (let i = 0; state === "pending" && i < tries; i++) {
      await deps.sleep(10_000);
      try {
        const now = mine(await deps.list()).find((x) => x.id === first.id);
        if (!now) { state = "gone"; break; }     // deleted by someone else meanwhile: nothing to delete
        state = now.state;
      } catch { state = "unknown"; }              // the state cannot be read: it is not deleted (it may be pending)
    }
    if (state === "gone" || state === "pending" || state === "unknown") continue;
    try { await deps.remove(first.id); n += 1; } catch { /* it stays; the cost check lists it */ }
  }
  return n;
}

/** Deletes the before-fix snapshots of one run (of one server, or of all). Only snapshots that carry this project's tags and the tag of this run. */
export async function deleteSnapshotsBefore(run: string, server?: string): Promise<number> {
  try {
    await checkAccount(true);
    return await deleteSnapshotsWith({
      list: () => snapshotsBefore(run),
      remove: async (id) => { sent += 1; await aws(["ec2", "delete-snapshot", "--snapshot-id", id]); },
      sleep,
    }, server);
  } catch { return 0; /* nothing deleted */ }
}

/**
 * Puts one of our own servers back to the snapshot taken before a fix of this run. AWS replaces the root disk with a copy
 * of the snapshot and restarts the server. Sent once. "NotSent": nothing was asked of AWS. "Unknown": we cannot tell.
 */
export async function restoreBefore(instanceId: string, server: string, run: string, waitMs: number): Promise<{ status: SendStatus; error?: string }> {
  let snapshot = "";
  try {
    await checkAccount(true);
    if (!(await instances()).some((i) => i.id === instanceId && i.name === server)) return { status: "NotSent", error: "This is not a running server of this project." };
    // The snapshot must be complete before AWS can use it. A small disk takes a minute or two.
    for (let i = 0; i < 40; i++) {
      const mine = (await snapshotsBefore(run)).filter((s) => s.server === server);
      if (!mine.length) return { status: "NotSent", error: "There is no snapshot of this server from before the fix." };
      const ready = mine.find((s) => s.state === "completed");
      if (ready) { snapshot = ready.id; break; }
      await sleep(10_000);
    }
    if (!snapshot) return { status: "NotSent", error: "The snapshot from before the fix is not complete yet." };
  } catch (e) { return { status: "NotSent", error: (e as Error).message }; }
  sent += 1;
  let task: string;
  try {
    task = await aws<string>(["ec2", "create-replace-root-volume-task", "--instance-id", instanceId, "--snapshot-id", snapshot, "--delete-replaced-root-volume",
      "--query", "ReplaceRootVolumeTask.ReplaceRootVolumeTaskId"]);
  } catch (e) { const text = (e as Error).message; return { status: refusedByAws(text) ? "NotSent" : "Unknown", error: text }; }
  const until = Date.now() + waitMs;
  while (Date.now() < until) {
    await sleep(10_000);
    try {
      const state = await aws<string>(["ec2", "describe-replace-root-volume-tasks", "--replace-root-volume-task-ids", task, "--query", "ReplaceRootVolumeTasks[0].TaskState"]);
      if (state === "succeeded") {
        await tagRootDisk(instanceId).catch(() => undefined);
        return { status: "Success" };
      }
      if (state === "failed" || state === "failed-detached") return { status: "Failed", error: `AWS could not replace the disk (${state}).` };
    } catch { /* ask again */ }
  }
  return { status: "Unknown", error: "AWS did not finish the replace of the disk in time." };
}

/** The new root disk gets the tags of its server, as the first disk had them. */
async function tagRootDisk(instanceId: string): Promise<void> {
  const [root, disks, tags] = await aws<[string, [string, string | null][], { Key: string; Value: string }[]]>(["ec2", "describe-instances", "--instance-ids", instanceId,
    "--query", "Reservations[0].Instances[0].[RootDeviceName,BlockDeviceMappings[].[DeviceName,Ebs.VolumeId],Tags]"]);
  const volume = disks.find(([name]) => name === root)?.[1];
  const keep = (tags ?? []).filter((t) => !t.Key.startsWith("aws:"));
  if (volume && keep.length) await aws(["ec2", "create-tags", "--resources", volume, "--tags", JSON.stringify(keep)]);
}

// ---------- the critical path (Goal 8) ----------

const exploitedCache = new Map<string, string | null>();
const CISA_FEED = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
let cisaList: { at: number; added: Map<string, string> } | null = null;
/** The public CISA list (about 2 MB), read at most once in 6 hours. Not readable: every CVE number is "unknown", so it is treated as critical, never as safe. */
async function cisaFeedLookup(valid: string[]): Promise<{ exploited: Map<string, string>; unknown: string[] }> {
  if (!cisaList || Date.now() - cisaList.at > 6 * 3600_000) {
    try {
      const res = await fetch(CISA_FEED, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`CISA list: HTTP ${res.status}`);
      cisaList = { at: Date.now(), added: parseCisaList(await res.json()) }; // throws on an empty or malformed list
    } catch { return { exploited: new Map(), unknown: valid }; }
  }
  const list = cisaList.added;
  return { exploited: new Map(valid.filter((c) => list.has(c)).map((c) => [c, list.get(c)!])), unknown: [] };
}
/**
 * Read-only: which of these CVE numbers are on the CISA list of flaws that attackers use (Known Exploited Vulnerabilities)?
 * Amazon Inspector's own vulnerability database answers, one CVE number for each call. Returns CVE number -> the day CISA listed it.
 * A CVE number that could not be looked up is left out: the rating of the notice and of the scanner still counts.
 */
/** CVE number -> the day CISA listed it. `unknown`: CVE numbers that could not be checked (over the limit, or the call failed). */
export async function knownExploited(cves: string[]): Promise<{ exploited: Map<string, string>; unknown: string[] }> {
  await checkAccount();
  const valid = [...new Set(cves)].filter((c) => /^CVE-\d{4}-\d{4,7}$/.test(c));
  // No Inspector (the open-source scanner is used): the public CISA list itself answers, one read for all CVE numbers (Goal 29).
  if (await scannerKind() === "oss") return cisaFeedLookup(valid);
  const ask = valid.slice(0, 200);
  const todo = ask.filter((c) => !exploitedCache.has(c));
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (cve) => {
      try {
        const added = await aws<string | null>(["inspector2", "search-vulnerabilities", "--filter-criteria", JSON.stringify({ vulnerabilityIds: [cve] }),
          "--query", "vulnerabilities[0].cisaData.dateAdded"], 20_000);
        exploitedCache.set(cve, added ? String(added).slice(0, 10) : null);
      } catch { /* not looked up: it is asked again with the next notice */ }
    }));
  }
  const out = new Map<string, string>();
  for (const c of ask) { const since = exploitedCache.get(c); if (since) out.set(c, since); }
  return { exploited: out, unknown: [...valid.slice(200), ...ask.filter((c) => !exploitedCache.has(c))] };
}

// ---------- the team memory (Goal 31) ----------

/** The one shared table of the lab account (lab/team-memory.sh). Every lab reads and writes the same one. */
export const TEAM_TABLE = "defense-factory-team-memory";

/** Writes one memory line to the shared table. A line with the same id is replaced (a patch changed it). */
export async function teamMemoryPut(item: TeamItem): Promise<void> {
  await checkAccount();
  await aws(["dynamodb", "put-item", "--table-name", TEAM_TABLE, "--item", JSON.stringify(toDynamo(item))], 20_000);
}

/** Reads every line of the shared table (the CLI follows the pages). */
export async function teamMemoryScan(): Promise<TeamItem[]> {
  await checkAccount();
  return readScan(await aws<unknown>(["dynamodb", "scan", "--table-name", TEAM_TABLE], 60_000));
}
