// Sample data for the five Operations cards (Issue #77): weekly patching, monthly image, rule checks, cost and tidy-up, earned automation.
// Everything here is invented: two made-up servers, made-up names, round dollar figures. Nothing real runs and nothing leaves the page.
// It uses the same pure rules as the lab (core/*.ts), so the cards behave the same way. State lives in memory; the sample log lines go to the sample ledger.

import { LIBRARY_FOLDERS, LIBRARY_LIMITS, librariesFromRun, type ServerLibraries } from "./core/libraries.ts";
import { SHIELD_LIMITS, isShieldService, type ShieldPlan } from "./core/shield.ts";
import type { Containers, ContainerJob, FleetChange, FunctionJob, Functions, Costs, CostJob, Earned, Fleet, ImageJob, Images, PatchJob, Patching, RuleJob, Rules } from "./backend.ts";
import { BASE, cannotMake, deletable, imageName, imageOutcome, imageSummary, newestImage, replaceTargets, rollbackTargets, type ImageProof, type LabImage, type ReplaceResult, type ServerImage } from "./core/images.ts";
import { exposureFromRun, type ServerExposure } from "./core/exposure.ts";
import { REACH_LIMITS, type NetFacts } from "./core/reach.ts";
import { readInspector } from "./core/inspector-images.ts";
import { judgeCandidate, proposeFix, type FixProposal } from "./core/image-fix.ts";
import { proposalFile, proposalSetText, type ProposalFile } from "./core/image-proposal.ts";
import { baseOs, containerOutcome, containerProofOk, containerSummary, newTagOf, packageRows, provenImages, rebuildSetText, rebuildTargets, rebuildWhat, type ContainerProof, type ImageProof as RebuiltProof, type ImageScan } from "./core/containers.ts";
import { fixSetText as fnSetText, fixTargets as fnTargets, fixWhat as fnWhat, functionOutcome, functionProofOk, functionSummary, libRows, runtimeRow, TARGET_RUNTIME, type FnProof, type FnScan, type FunctionProof } from "./core/functions.ts";
import { findWaste, monthly, tagGaps, tidyOutcome, tidyProofOk, tidySetText, tidyTargets, wasteSummary, type RawCosts, type TidyProof, type Waste } from "./core/costs.ts";
import { addEntry, OPERATOR, readLedger, type LedgerEntry, type Store } from "./core/ledger.ts";
import { sampleIntel, SAMPLE_INTEL_SOURCES } from "./core/intelsample.ts";
import { nextDue, patchOutcome, patchSetText, patchSummary, type MissingPatch, type PatchProof, type PatchState } from "./core/patching.ts";
import { countRules, fixOffers, fixSetText, fixTargets, groupFails, personGroups, ruleFixWhat, ruleOutcome, ruleProofOk, ruleRows, ruleSummary, type FixId, type RuleFinding, type RuleProof, type RuleSeverity } from "./core/rules.ts";
import { CLEAN_FIXES, CLEAN_RUNS, DEFAULT_LIMIT, FIX_TYPES, lastPromotion, MAX_LIMIT, recordText, type Promotion, type TypeRecord } from "./core/earned.ts";
import type { Timing } from "./core/timing.ts";
import { plural } from "./core/plural.ts";
import { batchSizeProblem, batchSizeText, fleetSettings, restartGate, windowProblem, windowText } from "./core/fleet.ts";
import { SAMPLE_DOER, SAMPLE_MANAGER, SAMPLE_PROMOTED_OUTCOME } from "./core/sample.ts";

const store: Store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* the cards still work */ } },
  removeItem: (k) => { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};
export const DOER = SAMPLE_DOER;
const REVIEWER = "Sample data. The read-back is invented.";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const log = (e: Omit<LedgerEntry, "id" | "at" | "who" | "mode"> & { at?: string; who?: string }): LedgerEntry => addEntry(store, { ...e, mode: "MOCK", approval: "HUMAN" })[0];

// ---------- the invented lab ----------

/** One made-up server. "patched": every approved patch is installed. */
interface Box { name: string; image: string; launched: string; scanned?: { op: "Scan" | "Install"; at: string }; patched: boolean; pending: number }
interface Sample {
  boxes: Box[]; images: { name: string; createdAt: string; builder: string }[]; lastScanAt?: string; lastInstallAt?: string; lastPatchProof?: PatchProof; lastImageProof?: ImageProof;
  findings: RuleFinding[] | null; ruleAt?: string; lastRuleProof?: RuleProof;
  raw: RawCosts; costCheck: { at: string; waste: Waste[]; gaps: { kind: string; missing: number; of: number }[] } | null; lastTidyProof?: TidyProof;
  containerCheck: { at: string; images: ImageScan[] } | null; lastContainerProof?: ContainerProof;
  functionCheck: { at: string; functions: FnScan[] } | null; lastFunctionProof?: FunctionProof;
  active: { id: string; card: "patch" | "image" | "rule" | "cost" | "container" | "function" } | null;
}

/** Ten invented patches. The first six are security patches. Server b misses the first eight, server a all ten. */
const CATALOG: (Omit<MissingPatch, "servers"> & { onB: boolean })[] = [
  ["sample-openssl", "3.0.9-1", "Critical", true, "SAMPLE-CVE-1"], ["sample-kernel", "6.1.50-2", "Important", true, "SAMPLE-CVE-2"], ["sample-curl", "8.4.0-1", "Important", true, "SAMPLE-CVE-3"],
  ["sample-glibc", "2.34-3", "Important", true, "SAMPLE-CVE-4"], ["sample-sudo", "1.9.15-1", "Moderate", true, "SAMPLE-CVE-5"], ["sample-zlib", "1.2.13-2", "Moderate", true, "SAMPLE-CVE-6"],
  ["sample-bash", "5.2.15-1", "", false, ""], ["sample-tzdata", "2026b-1", "", false, ""], ["sample-vim", "9.0.1-1", "", false, ""], ["sample-less", "633-2", "", false, ""],
].map(([name, version, severity, security, cve], i) => ({ name: name as string, version: version as string, severity: severity as string, security: security as boolean, cves: cve ? [cve as string] : [], onB: i < 8 }));
const BASE_INSTALLED = 120;
/** MOCK: which invented patches need a restart (real Patch Manager lists no restart need per patch, so a real row says "not known"). */
const SAMPLE_RESTART = new Set(["sample-kernel", "sample-glibc"]);

function fresh(): Sample {
  return {
    boxes: ["sample-server-a", "sample-server-b"].map((name) => ({ name, image: BASE, launched: ago(20), scanned: { op: "Scan" as const, at: ago(0.1) }, patched: false, pending: 0 })),
    images: [], lastScanAt: ago(0.1), findings: null,
    raw: {
      volumes: [
        { id: "sample-disk-1", state: "available", size: 25, type: "gp3", created: ago(12), tags: [{ Key: "Name", Value: "sample-lab-disk" }, { Key: "project", Value: "defense-factory" }, { Key: "owner", Value: "sample-owner" }] },
        { id: "sample-disk-2", state: "available", size: 100, type: "gp2", created: ago(60), tags: [{ Key: "Name", Value: "sample-other-disk" }] },
        { id: "sample-disk-3", state: "in-use", size: 50, type: "gp3", created: ago(90), tags: [{ Key: "Name", Value: "sample-other-server-disk" }] },
      ],
      snapshots: [
        { id: "sample-snap-1", size: 20, start: ago(8), tags: [{ Key: "Name", Value: "sample-lab-snapshot" }, { Key: "project", Value: "defense-factory" }, { Key: "owner", Value: "sample-owner" }] },
        { id: "sample-snap-2", size: 100, start: ago(200), tags: [{ Key: "Name", Value: "sample-old-image-disk" }] },
      ],
      servers: [{ id: "sample-other-server", state: "stopped", launched: ago(70), tags: [{ Key: "Name", Value: "sample-other-server" }], volumes: ["sample-disk-3"] }],
      addresses: [{ id: "sample-address-1", associated: false, tags: [{ Key: "Name", Value: "sample-other-address" }] }],
      images: [{ id: "sample-image-1", name: "sample-old-image", created: ago(200), snapshots: ["sample-snap-2"], tags: [{ Key: "Name", Value: "sample-old-image" }] }],
    },
    costCheck: null, containerCheck: null, functionCheck: null, active: null,
  };
}
let S = fresh();

// ---------- jobs: a job shows "running" on the first look and is done on the second ----------

interface Job { polls: number; running: () => unknown; finish: () => unknown; done?: unknown }
const jobs = new Map<string, Job>();
let seq = 0;
function busy(): void {
  if (S.active) throw new Error("Other sample work was running when you pressed this. Press again when it is done.");
}
function start(card: NonNullable<Sample["active"]>["card"], running: () => unknown, finish: () => unknown): { jobId: string } {
  busy();
  const id = `sample-job-${++seq}`;
  S.active = { id, card };
  jobs.set(id, { polls: 0, running, finish: () => { try { return finish(); } finally { S.active = null; } } });
  return { jobId: id };
}
function follow<T>(id: string): T {
  const j = jobs.get(id);
  if (!j) throw new Error("This sample job is not known any more.");
  if (j.done) return j.done as T;
  if (++j.polls < 2) return j.running() as T;
  j.done = j.finish();
  return j.done as T;
}
const active = (card: NonNullable<Sample["active"]>["card"]) => (S.active?.card === card ? S.active.id : undefined);

// ---------- weekly patching ----------

const missingFor = (b: Box) => (b.patched || !b.scanned ? [] : CATALOG.filter((p) => b.name.endsWith("-a") || p.onB));
function stateOf(b: Box): PatchState {
  if (!b.scanned) return { server: b.name, missing: 0, security: 0, installed: 0, restartPending: 0, failed: 0 };
  const list = missingFor(b);
  return { server: b.name, operation: b.scanned.op, at: b.scanned.at, missing: list.length, security: list.filter((p) => p.security).length,
    installed: BASE_INSTALLED + (b.patched ? CATALOG.filter((p) => b.name.endsWith("-a") || p.onB).length : 0), restartPending: b.pending, failed: 0 };
}
const missingList = (): MissingPatch[] => CATALOG.map(({ onB: _onB, ...p }) => ({ ...p, restart: SAMPLE_RESTART.has(p.name), servers: S.boxes.filter((b) => missingFor(b).includes(CATALOG.find((c) => c.name === p.name)!)).map((b) => b.name).sort() }))
  .filter((p) => p.servers.length > 0);

function patching(): Patching {
  const states = S.boxes.map(stateOf), missing = missingList(), id = active("patch");
  return { servers: states, missing, intel: sampleIntel(missing.flatMap((m) => m.cves)), intelSources: SAMPLE_INTEL_SOURCES, scope: { account: "sample-lab", region: "sample-region" }, patches: missing.length, set: patchSetText(missing), summary: patchSummary(states),
    schedule: { expression: "cron(0 2 ? * MON *)", lastRun: S.lastScanAt, status: "Success" },
    lastScanAt: S.lastScanAt, lastInstallAt: S.lastInstallAt, lastProof: S.lastPatchProof, due: nextDue(S.lastInstallAt),
    ...(id ? { job: { id, kind: kindOf.get(id) as "scan" | "install" } } : {}) };
}
const kindOf = new Map<string, string>();

function patchScan(): { jobId: string } {
  const r = start("patch",
    () => ({ kind: "scan", state: "running", results: S.boxes.map((b) => ({ server: b.name, status: "installing", note: "Scanning" })), entryId: "" } satisfies PatchJob),
    () => {
      const at = new Date().toISOString();
      S.boxes.forEach((b) => { b.scanned = { op: "Scan", at }; });
      S.lastScanAt = at;
      const entry = log({ kind: "patch-scan", what: `Patch scan on ${plural(S.boxes.length, "server")}: ${S.boxes.map((b) => b.name).join(", ")}`, outcome: patchSummary(S.boxes.map(stateOf)) });
      return { kind: "scan", state: "done", results: S.boxes.map((b) => ({ server: b.name, status: "installed", note: "" })), entryId: entry.id } satisfies PatchJob;
    });
  kindOf.set(r.jobId, "scan");
  return r;
}

function patchInstall(set: string, restart: boolean, windowReason?: string): { jobId: string } {
  // The restart window (Goal 33): an install that restarts the servers waits for it; a reason starts it anyway, and a line of the log says so.
  const w = fleetSettings(readLedger(store), "MOCK").window;
  const refusal = restartGate(w, restart, new Date());
  if (refusal) {
    const why = (windowReason ?? "").trim().slice(0, 200);
    if (!why) throw new Error(refusal);
    log({ kind: "window-override", what: "Restart outside the window", outcome: `The window is ${windowText(w)}. Reason: ${why}` });
  }
  const missing = missingList();
  if (!missing.length) throw new Error("No patch is missing. Scan first.");
  if (set !== patchSetText(missing)) throw new Error("The list of missing patches changed. Scan again, then approve.");
  const targets = S.boxes.filter((b) => missingFor(b).length > 0);
  const r = start("patch",
    () => ({ kind: "install", state: "running", results: targets.map((b, i) => ({ server: b.name, status: i === 0 ? "installing" : "waiting", note: "" })), entryId: "" } satisfies PatchJob),
    () => {
      const before = S.boxes.map(stateOf), startedAt = new Date().toISOString();
      for (const b of targets) { b.pending = restart ? 0 : missingFor(b).filter((p) => SAMPLE_RESTART.has(p.name)).length; b.patched = true; b.scanned = { op: "Install", at: new Date().toISOString() }; }
      const after = S.boxes.map(stateOf), results = targets.map((b) => ({ server: b.name, status: "installed" as const, note: "" }));
      const proof: PatchProof = { before, after, results, restart, patches: missing.length, startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: REVIEWER };
      S.lastInstallAt = proof.finishedAt; S.lastScanAt = proof.finishedAt; S.lastPatchProof = proof;
      const entry = log({ kind: "patched", what: `Install ${plural(missing.length, "patch")} on ${plural(targets.length, "server")}: ${targets.map((b) => b.name).join(", ")}`, outcome: patchOutcome(proof), patch: proof });
      return { kind: "install", state: "done", results, proof, entryId: entry.id } satisfies PatchJob;
    });
  kindOf.set(r.jobId, "install");
  return r;
}

// ---------- monthly image ----------

const serverImages = (): ServerImage[] => S.boxes.map((b) => ({ server: b.name, image: b.image, launched: b.launched, patch: stateOf(b) }));
const imageList = (): LabImage[] => S.images.map((i) => ({ ...i, state: "available" as const, installed: CATALOG.length, usedBy: S.boxes.filter((b) => b.image === i.name).map((b) => b.name) }));
const rollbackList = () => rollbackTargets(S.lastImageProof).filter((t) => t.to === BASE || S.images.some((i) => i.name === t.to));

function images(): Images {
  const list = imageList(), servers = serverImages(), newest = newestImage(list)?.name, id = active("image");
  const builder = S.boxes.find((b) => b.name.endsWith("-a"));
  return { servers, images: list, ...(newest ? { newest } : {}), summary: imageSummary(servers, list), baseName: "sample base image", due: nextDue(list.find((i) => i.name === newest)?.createdAt, new Date(), 30),
    cannotMake: cannotMake(builder && stateOf(builder)), replace: newest ? replaceTargets(servers, newest).map((s) => s.server) : [], old: deletable(list), rollback: rollbackList(),
    lastProof: S.lastImageProof, ...(id ? { job: { id, kind: kindOf.get(id) as ImageJob["kind"] } } : {}) };
}

function imageJob(kind: ImageJob["kind"], note: string, running: ReplaceResult[], finish: () => Omit<ImageJob, "kind" | "state">): { jobId: string } {
  const r = start("image", () => ({ kind, state: "running", note, results: running, entryId: "" } satisfies ImageJob), () => ({ kind, state: "done", ...finish() } satisfies ImageJob));
  kindOf.set(r.jobId, kind);
  return r;
}

function imageMake(): { jobId: string } {
  const builder = S.boxes.find((b) => b.name.endsWith("-a"));
  const why = cannotMake(builder && stateOf(builder));
  if (why) throw new Error(why);
  return imageJob("make", "Sample data: the image is made in a moment.", [], () => {
    const name = imageName();
    S.images.push({ name, createdAt: new Date().toISOString(), builder: builder!.name });
    const entry = log({ kind: "image-made", what: `Make the image ${name} from ${builder!.name}`, outcome: `Image ready. ${plural(CATALOG.length, "approved patch")} installed, none missing.` });
    return { note: "", results: [], outcome: `Image ${name} is ready.`, ok: true, entryId: entry.id };
  });
}

/** Moves the servers to `to`, one result each, and writes the proof. A replace starts fully patched; a roll-back gets the old patch state back. */
function moveServers(kind: ImageProof["kind"], image: string, moves: { server: string; to: string }[]): Omit<ImageJob, "kind" | "state"> {
  const before = serverImages(), startedAt = new Date().toISOString();
  const results: ReplaceResult[] = moves.map((m) => ({ server: m.server, from: S.boxes.find((b) => b.name === m.server)!.image, to: m.to, status: "replaced", note: "" }));
  const old = new Map((S.lastImageProof?.before ?? []).map((s) => [s.server, s.patch]));
  for (const m of moves) {
    const b = S.boxes.find((x) => x.name === m.server)!, prior = old.get(m.server);
    b.image = m.to; b.launched = new Date().toISOString();
    if (kind === "replace" || !prior) { b.patched = true; b.pending = 0; b.scanned = { op: "Scan", at: b.launched }; }
    else { b.patched = prior.missing === 0; b.pending = prior.restartPending; b.scanned = prior.operation ? { op: prior.operation, at: prior.at ?? b.launched } : undefined; }
  }
  const proof: ImageProof = { kind, image, results, before, after: serverImages(), startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: REVIEWER };
  S.lastImageProof = proof;
  const outcome = imageOutcome(proof);
  const entry = log({ kind: kind === "replace" ? "image-replace" : "image-rollback", what: `${kind === "replace" ? "Replace" : "Roll back"} ${plural(moves.length, "server")}: ${moves.map((m) => m.server).join(", ")}`, outcome, image: proof });
  return { note: "", results, proof, outcome, ok: true, entryId: entry.id };
}

function imageReplace(image: string): { jobId: string } {
  const newest = newestImage(imageList())?.name;
  if (!newest || image !== newest) throw new Error("The newest image changed. Read the page again, then approve.");
  const targets = replaceTargets(serverImages(), image);
  if (!targets.length) throw new Error("Every server runs from this image already.");
  return imageJob("replace", "", targets.map((t, i) => ({ server: t.server, from: t.image, to: image, status: i === 0 ? "replacing" : "waiting", note: "" })), () => moveServers("replace", image, targets.map((t) => ({ server: t.server, to: image }))));
}

function imageRollback(): { jobId: string } {
  const targets = rollbackList();
  if (!targets.length) throw new Error("There is nothing to roll back.");
  return imageJob("roll-back", "", targets.map((t, i) => ({ server: t.server, from: S.boxes.find((b) => b.name === t.server)!.image, to: t.to, status: i === 0 ? "replacing" : "waiting", note: "" })),
    () => moveServers("roll-back", targets[0].to, targets));
}

function imageDelete(): { jobId: string } {
  const names = deletable(imageList());
  if (!names.length) throw new Error("No old image can be deleted.");
  return imageJob("delete", "", [], () => {
    S.images = S.images.filter((i) => !names.includes(i.name));
    const entry = log({ kind: "image-deleted", what: `Delete ${plural(names.length, "old image")} that no server runs from: ${names.join(", ")}`, outcome: `Deleted ${plural(names.length, "old image")} and their snapshots.` });
    return { note: "", results: [], outcome: `Deleted ${plural(names.length, "old image")} and their snapshots.`, ok: true, entryId: entry.id };
  });
}

// ---------- rule checks ----------

type Seed = [rule: string, title: string, severity: RuleSeverity, service: string, kind: string, resources: string[], ours: boolean, fix?: FixId];
const SEEDS: Seed[] = [
  ["ec2_securitygroup_allow_ingress_from_internet_to_any_port", "Security groups do not allow ingress from the internet to any port", "high", "ec2", "AwsEc2SecurityGroup", ["sample-lab-security-group"], true, "close-inbound"],
  ["cloudformation_stacks_termination_protection_enabled", "CloudFormation stacks have termination protection enabled", "medium", "cloudformation", "AwsCloudFormationStack", ["sample-lab-stack"], true, "protect-stack"],
  ["ec2_instance_detailed_monitoring_enabled", "EC2 instances have detailed monitoring enabled", "low", "ec2", "AwsEc2Instance", ["sample-server-a", "sample-server-b"], true, "monitor-server"],
  ["ec2_ebs_volume_encryption", "EBS volumes are encrypted", "medium", "ec2", "AwsEc2Volume", ["sample-lab-disk"], true],
  ["s3_bucket_level_public_access_block", "S3 buckets have Block Public Access turned on", "high", "s3", "AwsS3Bucket", ["sample-lab-bucket-a"], true, "block-public"],
  ["s3_bucket_secure_transport_policy", "S3 buckets allow only HTTPS connections", "medium", "s3", "AwsS3Bucket", ["sample-lab-bucket-a"], true, "bucket-tls"],
  ["s3_bucket_secure_transport_policy", "S3 buckets allow only HTTPS connections", "medium", "s3", "AwsS3Bucket", ["sample-other-bucket-1", "sample-other-bucket-2"], false],
  ["s3_bucket_object_versioning", "S3 buckets have versioning turned on", "medium", "s3", "AwsS3Bucket", ["sample-lab-bucket-a", "sample-lab-bucket-b"], true, "bucket-versioning"],
  ["iam_root_mfa_enabled", "The root user has multi-factor authentication", "critical", "iam", "AwsIamUser", ["sample-root"], false],
  ["s3_bucket_public_access", "S3 buckets block public access", "high", "s3", "AwsS3Bucket", ["sample-other-bucket-1", "sample-other-bucket-2", "sample-other-bucket-3"], false],
  ["ec2_securitygroup_default_restrict_traffic", "Default security groups restrict all traffic", "high", "ec2", "AwsEc2SecurityGroup", ["sample-default-group-1", "sample-default-group-2"], false],
  ["cloudtrail_multi_region_enabled", "A multi-region trail is enabled", "medium", "cloudtrail", "AwsCloudTrailTrail", ["sample-trail"], false],
  ["vpc_flow_logs_enabled", "VPC flow logs are enabled", "medium", "vpc", "AwsEc2Vpc", ["sample-vpc-1", "sample-vpc-2"], false],
  ["rds_instance_backup_enabled", "RDS instances have backups enabled", "low", "rds", "AwsRdsDbInstance", ["sample-other-database"], false],
];
function baseFindings(): RuleFinding[] {
  const fails = SEEDS.flatMap(([rule, title, severity, service, kind, resources, ours, fix]): RuleFinding[] =>
    resources.map((resource) => ({ rule, title, severity, status: "FAIL", service, resource, kind, ours, ...(fix ? { fix } : {}), ref: resource })));
  const passes = Array.from({ length: 50 }, (_, i): RuleFinding => ({ rule: `sample_check_${i + 1}`, title: `Sample check ${i + 1} is met`, severity: "low", status: "PASS", service: "sample", resource: "sample resource", kind: "Sample", ours: false, ref: `sample-${i + 1}` }));
  return [...fails, ...passes];
}

function rules(): Rules {
  const id = active("rule");
  const base = { installed: true, due: nextDue(S.ruleAt, new Date(), 7), lastProof: S.lastRuleProof, ...(id ? { job: { id, kind: kindOf.get(id) as RuleJob["kind"] } } : {}) };
  const f = S.findings;
  if (!f || !S.ruleAt) return { ...base, checked: false };
  const counts = countRules(f), rest = groupFails(f.filter((x) => !x.ours));
  return { ...base, checked: true, at: S.ruleAt, seconds: 300, counts, summary: ruleSummary(counts, true), offers: fixOffers(f), set: fixSetText(fixTargets(f)),
    person: personGroups(f), rest: rest.slice(0, 8).map(({ rule, title, severity, service, count }) => ({ rule, title, severity, service, count })), restRules: rest.length,
    fresh: Date.now() - Date.parse(S.ruleAt) < 3_600_000 };
}

function ruleCheck(): { jobId: string } {
  const r = start("rule", () => ({ kind: "check", state: "running", note: "Sample data: Prowler does not run. The answer comes in a moment.", results: [], entryId: "" } satisfies RuleJob), () => {
    S.findings = S.findings ?? baseFindings(); S.ruleAt = new Date().toISOString();
    const summary = ruleSummary(countRules(S.findings), true);
    const entry = log({ kind: "rule-check", what: "Rule check of the sample account (invented findings)", outcome: summary });
    return { kind: "check", state: "done", note: "", results: [], outcome: summary, ok: true, entryId: entry.id } satisfies RuleJob;
  });
  kindOf.set(r.jobId, "check");
  return r;
}

function ruleFix(set: string, fixes: FixId[]): { jobId: string } {
  const f = S.findings;
  if (!f || !S.ruleAt) throw new Error("There is no rule check yet. Check first.");
  if (Date.now() - Date.parse(S.ruleAt) >= 3_600_000) throw new Error("The last rule check is more than an hour old. Check again, then approve.");
  if (set !== fixSetText(fixTargets(f))) throw new Error("The list of fixes changed. Check again, then approve.");
  const targets = fixTargets(f).filter((t) => fixes.includes(t.fix));
  if (!targets.length) throw new Error("No fix is ticked.");
  const r = start("rule", () => ({ kind: "fix", state: "running", note: "", results: targets.map((t, i) => ({ fix: t.fix, resource: t.resource, status: i === 0 ? "fixing" : "waiting", note: "" })), entryId: "" } satisfies RuleJob), () => {
    const startedAt = new Date().toISOString();
    const done = new Set(targets.map((t) => `${t.fix}|${t.ref}`));
    const after = f.map((x) => (x.fix && done.has(`${x.fix}|${x.ref}`) ? { ...x, status: "PASS" as const } : x));
    const results = targets.map((t) => ({ fix: t.fix, resource: t.resource, status: "fixed" as const, note: "" }));
    const proof: RuleProof = { results, rows: ruleRows(f, after, targets), startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: REVIEWER };
    S.findings = after; S.lastRuleProof = proof;
    const outcome = ruleOutcome(proof);
    const entry = log({ kind: "rule-fix", what: ruleFixWhat(targets), outcome, rules: proof });
    return { kind: "fix", state: "done", note: "", results, proof, outcome, ok: ruleProofOk(proof), entryId: entry.id } satisfies RuleJob;
  });
  kindOf.set(r.jobId, "fix");
  return r;
}

// ---------- container images ----------
/** Four invented images: one on an old base with findings, one on the newest base with none, and two read from Inspector's answer (Goal E). */
const sampleImages = (): ImageScan[] => [
  { tag: "sample-a-old", digest: "5a3c1e9d2b40", pushed: ago(300), os: "Amazon Linux 2023", scanned: true, counts: { CRITICAL: 2, HIGH: 9, MEDIUM: 20, LOW: 3, UNKNOWN: 0 }, total: 34,
    packages: [{ name: "sample-openssl-libs", installed: "3.0.1-1", fixed: "3.0.9-1", count: 6, worst: "CRITICAL", cves: ["SAMPLE-CVE-11"] }, { name: "sample-glibc", installed: "2.34-1", fixed: "2.34-3", count: 8, worst: "CRITICAL", cves: ["SAMPLE-CVE-12"] },
      { name: "sample-zlib", installed: "1.2.11-1", fixed: "1.2.13-2", count: 4, worst: "HIGH", cves: ["SAMPLE-CVE-13"] }] },
  { tag: "sample-b-current", digest: "c07d44aa91e2", pushed: ago(1), os: "Amazon Linux 2023", scanned: true, counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 }, total: 0, packages: [] },
  // Goal E (#533, M1): two invented images read from Inspector's answer, by the same reader the lab will use. One is complete with no finding
  // (one source: not an all-clear), one is not finished yet (could not be scanned: never "no finding").
  readInspector({ imageScanStatus: { status: "COMPLETE" }, imageScanFindings: { imageScanCompletedAt: ago(2), enhancedFindings: [] } }, "sample-c-inspector", "sha256:77aa10b3c5d2e9f0", ago(2)),
  readInspector({ imageScanStatus: { status: "PENDING" }, imageScanFindings: null }, "sample-d-pending", "sha256:9e41bb02d7c8a613", ago(0.2)),
];
/** The invented newest base. */
const SAMPLE_BASE = "2023.12.20261109.0";
/** Goal E (M2): two invented candidates of sample-a-old, judged by the real rule. One has fewer critical and high findings and none new; one has a new finding. */
const sampleCandidates = (images: ImageScan[]): NonNullable<Containers["candidates"]> => {
  const src = images.find((i) => i.tag === "sample-a-old");
  if (!src?.scanned) return [];
  const make = (tag: string, packages: ImageScan["packages"]): ImageScan => {
    const counts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 };
    for (const p of packages) counts[p.worst] += p.count;
    return { ...src, tag, counts, total: packages.reduce((n, p) => n + p.count, 0), packages };
  };
  const [openssl, glibc, zlib] = src.packages;
  const better = make("sample-a-old-on-2023.12.20261109.0", [{ ...zlib, count: 1 }]);
  const worse = make("sample-a-old-fix-5a3c1e9d", [{ ...openssl, count: 2 }, { ...glibc, count: 8 }, { name: "sample-curl", installed: "8.0-1", fixed: "8.1-1", count: 1, worst: "LOW", cves: ["SAMPLE-CVE-NEW"] }]);
  return [better, worse].map((c) => ({ candidate: `sample-df-candidates:${c.tag}`, source: `${src.tag}`, ...(({ verdict, text }) => ({ verdict, text }))(judgeCandidate(src, c)) }));
};
/** The proposed fixes of the sample images: the source repo is not DF's own, so a candidate goes to a different, DF-owned repo. */
const sampleFixes = (images: ImageScan[]): FixProposal[] => images.map((i) => proposeFix(i, "sample-lab-images", false, "sample-df-candidates", SAMPLE_BASE)).filter((f) => f.kind !== "none");
function containers(): Containers {
  const c = S.containerCheck, id = active("container");
  const base = { repo: "sample-lab-images", due: nextDue(c?.at, new Date(), 7), ...(id ? { job: { id } } : {}) };
  if (!c) return { ...base, checked: false };
  const offers = rebuildTargets(c.images, SAMPLE_BASE);
  return { ...base, checked: true, at: c.at, hasRepo: true, summary: containerSummary(c.images, 2, provenImages(S.lastContainerProof)), images: c.images, otherRepos: 2, base: SAMPLE_BASE, offers, set: rebuildSetText(offers),
    fresh: Date.now() - Date.parse(c.at) < 3_600_000, ...(S.lastContainerProof ? { proof: S.lastContainerProof } : {}),
    proposals: sampleFixes(c.images).map((f) => ({ tag: f.source.tag, kind: f.kind, text: f.reason, candidate: `${f.candidate.repo}:${f.candidate.tag}` })), proposalSet: proposalSetText(sampleFixes(c.images).map((f) => ({ tag: f.source.tag, kind: f.kind, candidate: `${f.candidate.repo}:${f.candidate.tag}` }))), candidates: sampleCandidates(c.images) };
}
function containerCheck(): { jobId: string } {
  return start("container", () => ({ state: "running", kind: "check" }) satisfies ContainerJob, () => {
    S.containerCheck = { at: new Date().toISOString(), images: sampleImages() };
    log({ kind: "container-check", what: "Container image check of the sample repo (invented, read-only)", outcome: containerSummary(S.containerCheck.images, 2) });
    return { state: "done", kind: "check" } satisfies ContainerJob;
  });
}
/** Goal E (M3): an approved list of proposals becomes proposed Dockerfile changes. `write` puts ONE file in a DF-owned folder and returns its path; nothing else is touched (no push, no pull request, no other repository). */
function containerPropose(set: string, write: (f: ProposalFile) => string): { files: string[]; entryId: string } {
  const c = S.containerCheck;
  if (!c) throw new Error("There is no check of this lab's repo yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= 3_600_000) throw new Error("The last container check is more than an hour old. Check again, then approve.");
  const fixes = sampleFixes(c.images);
  if (set !== proposalSetText(fixes.map((f) => ({ tag: f.source.tag, kind: f.kind, candidate: `${f.candidate.repo}:${f.candidate.tag}` })))) throw new Error("The list of proposals changed. Look again, then approve.");
  if (!fixes.length) throw new Error("No image has a proposed fix.");
  const verdicts = new Map(sampleCandidates(c.images).map((v) => [v.source, v.text]));
  const files = fixes.map((f) => write(proposalFile(f, "SAMPLE", SAMPLE_BASE, verdicts.get(f.source.tag))));
  const entry = log({ kind: "container-proposal", what: `Write ${files.length === 1 ? "one proposed Dockerfile change" : `${files.length} proposed Dockerfile changes`} for ${fixes.map((f) => f.source.tag).join(", ")}`, outcome: `Written as ${files.length === 1 ? "a file" : "files"} in the DF-owned folder: ${files.join(", ")}. Nothing was pushed, no pull request was opened, and no other repository was written. A person opens the pull request.` });
  return { files, entryId: entry.id };
}
function containerRebuild(set: string): { jobId: string } {
  const c = S.containerCheck;
  if (!c) throw new Error("There is no check of this lab's repo yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= 3_600_000) throw new Error("The last container check is more than an hour old. Check again, then approve.");
  const targets = rebuildTargets(c.images, SAMPLE_BASE);
  if (set !== rebuildSetText(targets)) throw new Error("The list of images changed. Look again, then approve.");
  if (!targets.length) throw new Error("No image to rebuild.");
  return start("container", () => ({ state: "running", kind: "rebuild", results: targets.map((t, i) => ({ tag: t.tag, newTag: t.newTag, status: i === 0 ? "building" : "waiting", note: "" })) }) satisfies ContainerJob, () => {
    const startedAt = new Date().toISOString();
    const made: ImageScan[] = [], proofs: RebuiltProof[] = [];
    for (const t of targets) {
      const before = c.images.find((i) => i.tag === t.tag)!;
      // The new image holds every library at its fixed version, and no finding.
      const after: ImageScan = { tag: t.newTag, digest: `${t.digest.slice(0, 6)}${"f".repeat(6)}`, pushed: new Date().toISOString(), os: baseOs(t.base), scanned: true, counts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 }, total: 0, packages: [],
        installed: Object.fromEntries(before.packages.map((p) => [p.name, p.fixed])) };
      made.push(after);
      proofs.push({ tag: t.tag, newTag: t.newTag, base: t.base, oldDigest: t.digest, newDigest: after.digest, before: before.total, after: 0, scanned: true, baseNow: after.os, baseOk: true,
        rows: packageRows(before, after, (_name, cve) => before.packages.filter((p) => p.cves?.includes(cve)).map((p) => p.fixed)), feed: "Sample advisory data. Nothing real ran." });
    }
    const results = targets.map((t) => ({ tag: t.tag, newTag: newTagOf(t.tag, t.base), status: "rebuilt" as const, note: `${t.newTag} is in the sample repo.` }));
    const proof: ContainerProof = { results, images: proofs, startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: "Sample data. Nothing real ran." };
    c.images = [...c.images, ...made];
    S.lastContainerProof = proof;
    const outcome = containerOutcome(proof);
    const entry = log({ kind: "container-fix", what: rebuildWhat(targets), outcome, containers: proof });
    return { state: "done", kind: "rebuild", results, proof, outcome, ok: containerProofOk(proof), entryId: entry.id } satisfies ContainerJob;
  });
}

// ---------- cost and tidy-up ----------

function costs(): Costs {
  const c = S.costCheck, id = active("cost");
  const base = { due: nextDue(c?.at, new Date(), 7), lastProof: S.lastTidyProof, ...(id ? { job: { id } } : {}) };
  if (!c) return { ...base, checked: false };
  const mine = tidyTargets(c.waste), others = c.waste.filter((w) => !w.can), shown = ({ ref: _ref, ...w }: Waste) => w;
  return { ...base, checked: true, at: c.at, summary: wasteSummary(c.waste), total: monthly(c.waste), mine: mine.map(shown), mineTotal: monthly(mine), set: tidySetText(mine),
    others: others.map(shown), othersTotal: monthly(others), gaps: c.gaps, fresh: Date.now() - Date.parse(c.at) < 3_600_000, listFile: "(sample data: there is no list file)" };
}

function costCheck(): Costs {
  if (active("cost")) throw new Error("A tidy-up is running. Wait until it is done.");
  const waste = findWaste(S.raw);
  S.costCheck = { at: new Date().toISOString(), waste, gaps: tagGaps(S.raw) };
  log({ kind: "cost-check", what: "Cost check of the sample account (invented, read-only)", outcome: wasteSummary(waste) });
  return costs();
}

function tidy(set: string): { jobId: string } {
  const c = S.costCheck;
  if (!c) throw new Error("There is no cost check yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= 3_600_000) throw new Error("The last cost check is more than an hour old. Check again, then approve.");
  const targets = tidyTargets(c.waste);
  if (!targets.length) throw new Error("This project has no leftover to delete.");
  if (set !== tidySetText(targets)) throw new Error("The list of leftovers changed. Check again, then approve.");
  return start("cost", () => ({ state: "running", results: targets.map((w, i) => ({ kind: w.kind, name: w.name, size: w.size, monthly: w.monthly, status: i === 0 ? "deleting" : "waiting", note: "" })), entryId: "" } satisfies CostJob), () => {
    const startedAt = new Date().toISOString(), gone = new Set(targets.map((w) => w.ref));
    S.raw = { ...S.raw, volumes: S.raw.volumes.filter((v) => !gone.has(v.id)), snapshots: S.raw.snapshots.filter((s) => !gone.has(s.id)) };
    const waste = findWaste(S.raw);
    S.costCheck = { ...c, waste, gaps: tagGaps(S.raw) };
    const results = targets.map((w) => ({ kind: w.kind, name: w.name, size: w.size, monthly: w.monthly, status: "deleted" as const, note: "" }));
    const proof: TidyProof = { results, left: tidyTargets(waste).length, startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: REVIEWER };
    S.lastTidyProof = proof;
    const outcome = tidyOutcome(proof);
    const entry = log({ kind: "tidied", what: `Delete ${plural(targets.length, "leftover")}: ${targets.map((w) => w.name).join(", ")}`, outcome, tidy: proof });
    return { state: "done", results, proof, outcome, ok: tidyProofOk(proof), entryId: entry.id } satisfies CostJob;
  });
}

// ---------- earned automation ----------

/**
 * The promotion of a sample fix type, read from the sample log: a reload keeps it, as the Audit line does (validation #91/2).
 * "Clear the sample log" ends it with the log. A sample promotion never runs anything by itself.
 */
function promotion(type: string): { promoted?: Promotion; demoted?: { at: string; who: string; why: string } } {
  const last = lastPromotion(readLedger(store), type, "MOCK");
  if (!last) return {};
  return last.kind === "promoted" ? { promoted: { entryId: last.id, at: last.at, who: last.who, limit: last.earned?.limit ?? DEFAULT_LIMIT, runs: 0 } }
    : { demoted: { at: last.at, who: last.who, why: last.outcome } };
}

function earned(): Earned {
  const types: TypeRecord[] = FIX_TYPES.map((info) => {
    const clean = info.id === "package";
    const { promoted, demoted } = clean ? promotion(info.id) : {};
    return { ...info, streak: clean ? CLEAN_FIXES + 1 : 0, streakRuns: clean ? CLEAN_RUNS : 0, open: 0, fixes: clean ? 8 : 0, runs: clean ? 3 : 0, failures: 0, rollbacks: 0, agreed: clean ? 6 : 0, disagreed: 0,
      clean, ...(promoted ? { promoted } : {}), ...(!promoted && demoted ? { demoted } : {}) };
  });
  const timings: Timing[] = [{ type: "package", runs: 6, fastest: 40, usual: 90, slowest: 150 }];
  return { types, timings, rule: { fixes: CLEAN_FIXES, runs: CLEAN_RUNS }, defaultLimit: DEFAULT_LIMIT, maxLimit: MAX_LIMIT, named: false, managers: [SAMPLE_MANAGER] };
}

function promote(type: string, limit: number): void {
  const rec = earned().types.find((t) => t.id === type);
  if (!rec) throw new Error("This fix type is not known.");
  if (rec.never) throw new Error(rec.never);
  if (rec.promoted) throw new Error("This fix type is promoted already.");
  const asked = Math.round(Number(limit));
  if (!(asked >= 1 && asked <= MAX_LIMIT)) throw new Error(`The limit must be 1 to ${MAX_LIMIT} ${rec.unit}s.`);
  // As in the lab: only a manager promotes. On sample data the sample manager does it, never the ops engineer.
  log({ kind: "promoted", who: SAMPLE_MANAGER, what: rec.name, earned: { type: rec.id, limit: asked, streak: rec.streak },
    outcome: `${SAMPLE_PROMOTED_OUTCOME} Limit: at most ${plural(asked, rec.unit)} in one run. ${rec.terms} Record at this time: ${recordText(rec, true)}` });
}

function demote(type: string): void {
  const rec = earned().types.find((t) => t.id === type);
  if (!rec?.promoted) throw new Error("This fix type is not promoted.");
  const outcome = "Stopped by a person. A fix of this type waits for Approve again.";
  log({ kind: "demoted", what: rec.name, outcome, earned: { type: rec.id, why: "stopped" } });
}

// ---------- fleet settings (Goal 33) ----------
/** The batch size of the sample log; the sample manager sets it. A reload keeps it, and "Clear the sample log" ends it with the log. */
function fleet(): Fleet {
  return { settings: fleetSettings(readLedger(store), "MOCK"), named: false, managers: [SAMPLE_MANAGER] };
}

function setFleet(change: FleetChange): void {
  const hasSize = change.batchSize !== undefined, hasWindow = change.window !== undefined;
  if (!hasSize && !hasWindow) throw new Error("Nothing to change: give a batch size or a window.");
  const problem = (hasSize ? batchSizeProblem(change.batchSize) : "") || (hasWindow ? windowProblem(change.window) : "");
  if (problem) throw new Error(problem);
  const was = fleet().settings;
  if (hasSize) log({ kind: "fleet-setting", who: SAMPLE_MANAGER, what: "Batch size", outcome: batchSizeText(change.batchSize!, was.batchSize), fleet: { batchSize: change.batchSize } });
  if (hasWindow) {
    const w = change.window ?? null;
    log({ kind: "fleet-setting", who: SAMPLE_MANAGER, what: "Restart window", outcome: `Restart window: ${windowText(w)} (was: ${windowText(was.window)}).`, fleet: { window: w ? { start: w.start, end: w.end } : null } });
  }
}

// ---------- Lambda functions ----------
/** Two invented functions: one on an old runtime, one with an old library. */
const sampleFunctions = (): FnScan[] => [
  { name: "sample-fn-old-runtime", runtime: "python3.8", status: "deprecated", since: "2024-10-14", codeSha: "a1b2c3d4e5f6", lastModified: ago(200), scanned: true, libs: [], installed: {}, osvOk: true },
  { name: "sample-fn-old-library", runtime: "python3.13", status: "supported", codeSha: "0f9e8d7c6b5a", lastModified: ago(150), scanned: true, osvOk: true, installed: { urllib3: "1.26.4" },
    libs: [{ name: "urllib3", installed: "1.26.4", trivyFixed: "1.26.19", osvFixed: "1.26.19", ids: ["SAMPLE-CVE-21", "SAMPLE-CVE-22"], count: 2, worst: "HIGH", trivy: true, osv: true }] },
];
function functions(): Functions {
  const c = S.functionCheck, id = active("function");
  const base = { prefix: "sample-fn-", due: nextDue(c?.at, new Date(), 7), ...(id ? { job: { id } } : {}) };
  if (!c) return { ...base, checked: false };
  const offers = fnTargets(c.functions);
  return { ...base, checked: true, at: c.at, summary: functionSummary(c.functions, 3), functions: c.functions, otherFunctions: 3, target: TARGET_RUNTIME, offers, set: fnSetText(offers),
    fresh: Date.now() - Date.parse(c.at) < 3_600_000, ...(S.lastFunctionProof ? { proof: S.lastFunctionProof } : {}) };
}
function functionCheck(): { jobId: string } {
  return start("function", () => ({ state: "running", kind: "check" }) satisfies FunctionJob, () => {
    S.functionCheck = { at: new Date().toISOString(), functions: S.functionCheck?.functions ?? sampleFunctions() };
    log({ kind: "function-check", what: "Function check of the sample functions (invented, read-only)", outcome: functionSummary(S.functionCheck.functions, 3) });
    return { state: "done", kind: "check" } satisfies FunctionJob;
  });
}
function functionFix(set: string): { jobId: string } {
  const c = S.functionCheck;
  if (!c) throw new Error("There is no check of this lab's functions yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= 3_600_000) throw new Error("The last function check is more than an hour old. Check again, then approve.");
  const targets = fnTargets(c.functions);
  if (set !== fnSetText(targets)) throw new Error("The list of functions changed. Look again, then approve.");
  if (!targets.length) throw new Error("No function to fix.");
  return start("function", () => ({ state: "running", kind: "fix", results: targets.map((t, i) => ({ name: t.name, status: i === 0 ? "working" : "waiting", note: "" })) }) satisfies FunctionJob, () => {
    const startedAt = new Date().toISOString();
    const proofs: FnProof[] = [], fixed: FnScan[] = [];
    for (const t of targets) {
      const before = c.functions.find((f) => f.name === t.name)!;
      const after = { scanned: true, libs: [], osvOk: true, installed: Object.fromEntries(before.libs.map((l) => [l.name, l.trivyFixed])) };
      const to = t.toRuntime ?? t.runtime;
      proofs.push({ name: t.name, oldSha: before.codeSha, newSha: `${before.codeSha.slice(0, 6)}${"f".repeat(6)}`, scanned: true, invoked: true, ...(t.toRuntime ? { runtime: runtimeRow(t.runtime, t.toRuntime, to, to.replace("python", "")) } : {}),
        libs: libRows(before, after, after.installed), left: 0, osvOk: true, feed: "Sample advisory data. Nothing real ran." });
      fixed.push({ ...before, runtime: to, status: "supported", since: undefined, libs: [], installed: after.installed, codeSha: `${before.codeSha.slice(0, 6)}${"f".repeat(6)}` });
    }
    const results = targets.map((t) => ({ name: t.name, status: "done" as const, note: "Changed and read back. See the proof for what was proven." }));
    const proof: FunctionProof = { results, functions: proofs, startedAt, finishedAt: new Date().toISOString(), approver: OPERATOR, approval: "HUMAN", doer: DOER, reviewer: "Sample data. Nothing real ran." };
    c.functions = fixed;
    S.lastFunctionProof = proof;
    const outcome = functionOutcome(proof);
    const entry = log({ kind: "function-fix", what: fnWhat(targets), outcome, functions: proof });
    return { state: "done", kind: "fix", results, proof, outcome, ok: functionProofOk(proof), entryId: entry.id } satisfies FunctionJob;
  });
}

/** The same calls as the lab bridge, answered from invented data. */
/** Goal J (#561), MOCK: what the read-only listeners command would give for the two sample servers. The first server is read; the second answer is cut (no end line), so it says "not read". */
const SAMPLE_TABLE = [
  `tcp LISTEN 0 128 0.0.0.0:443 0.0.0.0:* users:(("sample-proxy",pid=410,fd=6))`,
  `tcp LISTEN 0 128 [::]:443 [::]:* users:(("sample-proxy",pid=410,fd=7))`,
  `tcp LISTEN 0 128 127.0.0.1:8443 0.0.0.0:* users:(("sample-proxy",pid=410,fd=8))`,
  `tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:* users:(("sample-sshd",pid=300,fd=3))`,
  `OWNER 410 sample-openssl`, `OWNER 300 sample-bash`, `END 4`,
].join("\n");
function listeners(only?: string[]): { servers: ServerExposure[]; limits: string } {
  // Goal X (#613): the first server's network rules, invented: one rule lets the whole internet to port 443; nothing else comes in.
  const net: NetFacts = {
    groups: ["sg-sample"], publicIp: true, route: "internet",
    rules: [{ id: "sgr-sample-https", group: "sg-sample", proto: "tcp", from: 443, to: 443, source: { kind: "v4", value: "0.0.0.0/0" } }],
    nacl: [{ num: 100, action: "allow", proto: "-1", from: null, to: null, cidr: "0.0.0.0/0" }],
  };
  const read = (b: { name: string }): ServerExposure => {
    const one = exposureFromRun(b.name, { status: "Success", output: b.name === S.boxes[0].name ? SAMPLE_TABLE : SAMPLE_TABLE.split("\n").slice(0, 2).join("\n") });
    return one.read && b.name === S.boxes[0].name ? { ...one, net } : one;
  };
  return { limits: `The server's own socket table was read. ${REACH_LIMITS}`, servers: S.boxes.filter((b) => !only || only.includes(b.name)).map(read) };
}
/** Goal Z (#616), MOCK: the libraries read for the two sample servers. The first server is read and has one invented library; the second answer is cut (no end line): not read. */
function libraries(only?: string[]): { servers: ServerLibraries[]; limits: string; folders: readonly string[] } {
  const read = (b: { name: string }): ServerLibraries =>
    librariesFromRun(b.name, { status: "Success", output: b.name === S.boxes[0].name
      ? ["FOLDER /opt", "LIB CVE-2026-0001 npm sample-lib 1.0.0 1.0.2 /opt/sample-app/package-lock.json", "END 1 0"].join("\n")
      : "FOLDER /opt" });
  return { limits: LIBRARY_LIMITS, folders: LIBRARY_FOLDERS, servers: S.boxes.filter((b) => !only || only.includes(b.name)).map(read) };
}
/** Goal Y (#619), MOCK: the dry run of a shield for a sample server. One invented service state and one invented rule (a documentation address range). Nothing is ever changed in MOCK. */
function shield(server: string, service: string): { plan: ShieldPlan; limits: string } {
  const at = new Date().toISOString();
  const base = { planId: "00000000-0000-4000-8000-000000000001", server, notes: [] as string[], at };
  if (!isShieldService(service)) return { limits: SHIELD_LIMITS, plan: { ...base, notes: [`${service.slice(0, 60)} is not on the list of services a shield may stop.`] } };
  return { limits: SHIELD_LIMITS, plan: { ...base, service: { name: service, active: "active", enabled: "enabled", ports: ["tcp:8080"] },
    rule: { groupName: "sample-group", proto: "tcp", from: 8080, to: 8080, cidr: "192.0.2.0/24", description: "sample rule" }, sharedBy: 1 } };
}
export const sampleOps = {
  listeners, libraries, shield,
  patching: (): Patching => patching(), patchScan, patchInstall, patchJob: (id: string) => follow<PatchJob>(id),
  images: (): Images => images(), imageMake, imageReplace, imageRollback, imageDelete, imageJob: (id: string) => follow<ImageJob>(id),
  rules: (): Rules => rules(), ruleCheck, ruleFix, ruleJob: (id: string) => follow<RuleJob>(id),
  containers: (): Containers => containers(), containerCheck, containerRebuild, containerPropose, containerJob: (id: string) => follow<ContainerJob>(id),
  functions: (): Functions => functions(), functionCheck, functionFix, functionJob: (id: string) => follow<FunctionJob>(id),
  costs: (): Costs => costs(), costCheck, tidy, costJob: (id: string) => follow<CostJob>(id),
  earned: (): Earned => earned(), promote, demote, fleet, setFleet,
};
