// Container images (Goal 12): the Operations tab's Container images card.
// One click lists the images of THIS LAB's own ECR repo (defense-factory-<lab>-images) and scans each with Trivy, run as a throwaway docker container (`docker run --rm`, official image pinned by digest, read-only).
// Another repo of the account is counted and named "not scanned here". Nothing is written to AWS by a check.
// The tags of the repo itself are read first: a repo with this lab's name but without this project's tags is treated like any other repo.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { candidatesOf, proposeFix, type FixProposal } from "../app/src/core/image-fix.ts";
import { proposalFile, proposalPath, proposalSetText } from "../app/src/core/image-proposal.ts";
import { readInspector, type InspectorFinding, type InspectorImageReport, type InspectorSecondRead } from "../app/src/core/inspector-images.ts";
import { alasAdvisoryOf, alasFixedOf, feedReason, feedStaleDays } from "../app/src/core/alas.ts";
import { BASE_TAG, baseOs, containerOutcome, containerProofOk, containerSummary, dbProblem, packageRows, provenImages, readTrivy, rebuildSetText, rebuildTargets, rebuildWhat, withDbCheck,
  type ContainerProof, type ImageProof, type ImageScan, type RebuildResult, type RebuildTarget, type TrivyReport } from "../app/src/core/containers.ts";
import { loadAlas } from "./alas.ts";
import { nextDue } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { aws, checkAccount, clean } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { LAB } from "./lab.ts";

const DIR = process.env.DF_CONTAINERS_DIR ?? join(dirname(ledger.LEDGER_FILE), "containers");
const LAST = join(DIR, "last-check.json");
/** Trivy keeps its vulnerability database here, outside Git. It is mounted into the throwaway container. */
export const CACHE = process.env.DF_TRIVY_CACHE ?? join(homedir(), ".AGENTS-temp", "defense-factory", "trivy-cache");
/** The official Trivy image, pinned by digest (Trivy 0.76.2, read 12 Nov 2026). No scanner is installed on the machine; plain docker runs it, on any docker runtime. */
export const TRIVY_IMAGE = process.env.DF_TRIVY_IMAGE ?? "ghcr.io/aquasecurity/trivy@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb";
const DOCKER = process.env.DF_DOCKER ?? "docker";
const DAYS = 7;   // the next check is due in 7 days
/** A rebuild is approved on a check that is less than an hour old. */
const FRESH_MS = 60 * 60_000;
/** What the Approve covers: the exact images (tag and digest) and the base. */
const setDigest = (targets: RebuildTarget[]): string => createHash("sha256").update(rebuildSetText(targets)).digest("hex");
/** Goal E (#533): the ONE folder that proposed Dockerfile changes are written to, next to the lab's log. Nothing else is written, and nothing is pushed. */
export const PROPOSALS = process.env.DF_PROPOSALS_DIR ?? join(dirname(ledger.LEDGER_FILE), "proposals");
/** This lab's own repo. A name that another lab or another project could not have. */
export const REPO = `defense-factory-${LAB.name}-images`;

export class ContainerRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Check { at: string; /** Goal E (#533): what Amazon Inspector says about the same images (a second source). Absent when it was not read. */ inspector?: ImageScan[]; /** When Trivy's database was updated, as read at this check. */ db?: string; repo: boolean; images: ImageScan[]; otherRepos: number; /** The newest Amazon Linux 2023 base when the check ran: what a rebuild would use. */ base?: string }
interface Job { state: "running" | "done"; error?: string; kind?: "check" | "rebuild"; results?: RebuildResult[]; proof?: ContainerProof; outcome?: string; ok?: boolean; entryId?: string }
const jobs = new Map<string, Job>();
let last: Check | null | undefined;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
export const containersBusy = () => [...jobs.values()].some((j) => j.state === "running");

function lastCheck(): Check | null {
  if (last === undefined) { try { last = JSON.parse(readFileSync(LAST, "utf8")) as Check; } catch { last = null; } }
  return last;
}

/** The proposed fixes of the last check. The source is this lab's own repo and so is the candidate (a NEW tag; the old tag stays). */
// One proposal per image tag. Trivy's read comes first; when it gives none (clean, or unread) the Amazon Inspector read of the SAME tag is tried, so a finding only the second source reports still enters the flow (Goal E).
const fixesOf = (c: Check): FixProposal[] => (c.repo ? c.images.map((i) => { const f = proposeFix(i, REPO, true, REPO, c.base); const second = c.inspector?.find((x) => x.tag === i.tag); return f.kind === "none" && second ? proposeFix(second, REPO, true, REPO, c.base) : f; }).filter((f) => f.kind !== "none") : []);
/** The files an approval would write: the name and the full text of each. The approval is bound to these, so a rescan that changes a package or a version is a changed list. */
const madeOf = (c: Check, fixes: FixProposal[]) => fixes.map((f) => { const file = proposalFile(f, "LAB", c.base ?? ""); return { path: proposalPath(PROPOSALS, file.name), text: file.text }; });
const proposalDigest = (c: Check, fixes: FixProposal[]): string => createHash("sha256").update(proposalSetText(madeOf(c, fixes).map((m) => ({ tag: m.path, kind: "file", candidate: m.text })))).digest("hex");

/** True when the repo carries this project's tag and this lab's Lab tag. Read on the repo itself, not on a list. */
async function repoIsOurs(arn: string): Promise<boolean> {
  const n = await aws<number>(["ecr", "list-tags-for-resource", "--resource-arn", arn,
    "--query", `length(tags[?(Key=='project' && Value=='defense-factory') || (Key=='Lab' && Value=='${LAB.name}')])`]);
  return n === 2;
}

/** Trivy on one image, as JSON, in a throwaway container (`--rm`, named, so a stuck one can be removed). The ECR login is a short-lived token read now:
 *  it goes to the container by name (`-e NAME`), so it is never in a command line; it lives only in this child process's environment. */
export function trivyArgs(image: string, name: string, listAll = false): string[] {
  return ["run", "--rm", "--name", name, "-e", "TRIVY_USERNAME", "-e", "TRIVY_PASSWORD", "-v", `${CACHE}:/cache`, TRIVY_IMAGE,
    "image", "--platform", "linux/amd64", "--scanners", "vuln", ...(listAll ? ["--list-all-pkgs"] : []), "--format", "json", "--quiet", "--cache-dir", "/cache", image];
}
function trivy(image: string, token: string, listAll = false): Promise<TrivyReport> {
  mkdirSync(CACHE, { recursive: true });
  const name = `df-trivy-${randomUUID().slice(0, 8)}`;
  return new Promise((resolve, reject) => {
    execFile(DOCKER, trivyArgs(image, name, listAll), { timeout: 5 * 60_000, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, TRIVY_USERNAME: "AWS", TRIVY_PASSWORD: token } }, (err, stdout, stderr) => {
      if (err) {
        // A scan that timed out or was cut must not leave its container: remove it by name (harmless when it is already gone).
        execFile(DOCKER, ["rm", "-f", name], () => undefined);
        return reject(new Error(clean(String(stderr).split("\n").filter(Boolean).slice(-2).join(" ") || err.message)));
      }
      try { resolve(JSON.parse(stdout) as TrivyReport); } catch { reject(new Error("The scan did not give an answer that could be read.")); }
    });
  });
}

/** When Trivy's vulnerability database was last updated (read from its cache), and a problem when that is unknown, in the future or older than 7 days: such a database is no source. */
export function trivyDb(now = new Date()): { updated?: string; problem?: string } {
  try { return dbProblem((JSON.parse(readFileSync(join(CACHE, "db", "metadata.json"), "utf8")) as { UpdatedAt?: string }).UpdatedAt, now); }
  catch { return dbProblem(undefined, now); }
}

/** The newest Amazon Linux 2023 tag of the public base repo (one page of the registry's tag list; a full page is refused, not guessed). Undefined when it cannot be read. */
export async function newestBase(): Promise<string | undefined> {
  try {
    const tok = ((await (await fetch("https://public.ecr.aws/token/")).json()) as { token?: string }).token;
    const res = await fetch("https://public.ecr.aws/v2/amazonlinux/amazonlinux/tags/list?n=1000", { headers: { authorization: `Bearer ${tok}` } });
    const tags = ((await res.json()) as { tags?: string[] }).tags ?? [];
    if (!tags.length || tags.length >= 1000) return undefined;
    return tags.filter((t) => BASE_TAG.test(t)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
  } catch { return undefined; }
}

/** Goal E (#533): what Amazon Inspector says about one image: ONE read-only call. Any failure (not subscribed, not scanned yet, unreadable) is "could not be scanned", never "no finding". */
export async function inspectorScan(tag: string, digest: string, pushed: string): Promise<ImageScan> {
  try {
    const report = await aws<InspectorImageReport>(["ecr", "describe-image-scan-findings", "--repository-name", REPO, "--image-id", `imageDigest=${digest}`], 120_000);
    // A clean image has no list in the registry's answer: ask Inspector itself (read-only; the CLI follows every page). Any failure here leaves the first answer as it is: NOT PROVEN.
    let second: InspectorSecondRead | undefined;
    if (!Array.isArray(report?.imageScanFindings?.enhancedFindings)) {
      const hex = digest.replace(/^sha256:/, "");
      try {
        const [cov, found] = await Promise.all([
          aws<{ coveredResources?: InspectorSecondRead["coverage"] }>(["inspector2", "list-coverage", "--filter-criteria", JSON.stringify({ ecrRepositoryName: [{ comparison: "EQUALS", value: REPO }] })], 120_000),
          aws<{ findings?: InspectorFinding[] }>(["inspector2", "list-findings", "--filter-criteria", JSON.stringify({ ecrImageHash: [{ comparison: "PREFIX", value: hex }] })], 120_000),
        ]);
        second = { coverage: cov?.coveredResources, findings: found?.findings };
      } catch { second = undefined; }
    }
    return readInspector(report, tag, digest, pushed, new Date(), second);
  } catch (e) {
    const why = clean((e as Error).message).split("\n")[0].slice(0, 200);
    return { ...readInspector(null, tag, digest, pushed), error: `Inspector gave no answer for this image: ${why}` };
  }
}

/** Reads the lab's repo and scans its images. Read-only. */
async function check(): Promise<Check> {
  await checkAccount(true);
  const repos = await aws<{ n: string; arn: string; uri: string }[]>(["ecr", "describe-repositories", "--query", "repositories[].{n:repositoryName,arn:repositoryArn,uri:repositoryUri}"]);
  const mine = (repos ?? []).find((r) => r.n === REPO);
  const own = !!mine && await repoIsOurs(mine.arn);
  const otherRepos = (repos ?? []).filter((r) => r.n !== REPO || !own).length;
  const images: ImageScan[] = [], inspector: ImageScan[] = [];
  if (mine && own) {
    const rows = await aws<{ digest: string; pushed: string; tags: string[] | null }[]>(["ecr", "describe-images", "--repository-name", REPO,
      "--query", "imageDetails[].{digest:imageDigest,pushed:imagePushedAt,tags:imageTags}"]);
    const token = Buffer.from(await aws<string>(["ecr", "get-authorization-token", "--query", "authorizationData[0].authorizationToken"]), "base64").toString("utf8").replace(/^AWS:/, "");
    for (const row of (rows ?? []).sort((a, b) => a.pushed.localeCompare(b.pushed))) {
      for (const tag of row.tags ?? []) {
        let scan: ImageScan;
        try { scan = readTrivy(await trivy(`${mine.uri}:${tag}`, token), tag, row.digest, row.pushed); }
        catch (e) { scan = { ...readTrivy(null, tag, row.digest, row.pushed), error: clean((e as Error).message) }; }
        log(`container check ${tag}: ${scan.scanned ? `${scan.total} findings` : `not scanned (${scan.error})`}`);
        images.push(scan);
        const second = await inspectorScan(tag, row.digest, row.pushed);
        log(`container check ${tag} (Inspector): ${second.scanned ? `${second.total} findings` : `not scanned (${second.error})`}`);
        inspector.push(second);
      }
    }
  }
  // The database date is read at every check, not only at a rebuild: a database that is no source makes every scan "could not be scanned" (Issue #136, F5).
  const db = images.some((i) => i.scanned) ? trivyDb() : {};
  const made: Check = { at: new Date().toISOString(), repo: !!mine && own, images: images.map((i) => withDbCheck(i, db.problem)), ...(inspector.length ? { inspector } : {}), otherRepos, ...(db.updated ? { db: db.updated } : {}), base: await newestBase() };
  last = made;
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LAST, JSON.stringify(made));
  return made;
}

/** Everything the card shows. Read-only: it reads the last check from this Mac. */
export async function containersNow() {
  await checkAccount();
  const c = lastCheck();
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  const base = { repo: REPO, due: nextDue(c?.at, new Date(), DAYS), ...(running ? { job: { id: running[0] } } : {}) };
  if (!c) return { ...base, checked: false as const };
  const offers = c.repo ? rebuildTargets(c.images, c.base) : [], fixes = fixesOf(c);
  const proof = ledger.readAll().reverse().find((e) => e.kind === "container-fix" && e.containers)?.containers;
  return { ...base, checked: true as const, at: c.at, hasRepo: c.repo, summary: containerSummary(c.images, c.otherRepos, provenImages(proof), c.inspector), images: c.images, ...(c.inspector ? { inspector: c.inspector, candidates: candidatesOf(c.inspector) } : {}), otherRepos: c.otherRepos,
    base: c.base ?? null, offers, set: setDigest(offers), fresh: Date.now() - Date.parse(c.at) < FRESH_MS, ...(proof ? { proof } : {}),
    proposals: fixes.map((f) => ({ tag: f.source.tag, kind: f.kind, text: f.reason, candidate: `${f.candidate.repo}:${f.candidate.tag}` })), proposalSet: proposalDigest(c, fixes) };
}

export function containerJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new ContainerRefusal(404, "Not found.");
  return { state: j.state, error: j.error, kind: j.kind, results: j.results, proof: j.proof, outcome: j.outcome, ok: j.ok, entryId: j.entryId };
}

/** One click: scan this lab's images. It takes a short while (the first scan also loads Trivy's database). It changes nothing in AWS. */
export async function startContainerCheck(who: string, approval: Approval) {
  await checkAccount(true);
  if (containersBusy()) throw new ContainerRefusal(409, "A check is already running.");
  const id = randomUUID(), job: Job = { state: "running" };
  jobs.set(id, job);
  void (async () => {
    try {
      const made = await check();
      ledger.record({ kind: "container-check", mode: "LAB", who, approval, what: "Container image check of this lab's repo (read-only)", outcome: containerSummary(made.images, made.otherRepos, [], made.inspector) });
      log(`container check: ${containerSummary(made.images, made.otherRepos, [], made.inspector)}`);
    } catch (e) { job.error = clean((e as Error).message); log(`container check failed: ${job.error}`); }
    job.state = "done";
  })();
  return { jobId: id };
}

// ---------- rebuild on the newest base (one Approve) ----------

const REBUILD_TIMEOUT = 10 * 60_000;

/** Runs docker (or any command) and gives its output. Never uses a shell. `input` goes to its stdin (used for the registry password, so it is never in a command line). */
function run(cmd: string, args: string[], env: NodeJS.ProcessEnv, input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout: REBUILD_TIMEOUT, maxBuffer: 64 * 1024 * 1024, env }, (err, stdout, stderr) => {
      if (err) return reject(new Error(clean(String(stderr).split("\n").filter(Boolean).slice(-2).join(" ") || err.message)));
      resolve(String(stdout));
    });
    if (input !== undefined) child.stdin?.end(input);
  });
}

/** ECR's digest of one tag of the repo, or undefined when the tag does not exist. Any other answer is an error: a "no" is only a "no" when ECR says so. */
async function digestOf(tag: string): Promise<string | undefined> {
  try {
    const d = await aws<string>(["ecr", "describe-images", "--repository-name", REPO, "--image-ids", `imageTag=${tag}`, "--query", "imageDetails[0].imageDigest"]);
    return d || undefined;
  } catch (e) {
    if (/ImageNotFoundException/.test((e as Error).message)) return undefined;
    throw e;
  }
}

/** The text of a docker image build, step by step: what is made is only what this function names. The base tag is checked against BASE_TAG before it gets here. */
async function rebuildOne(t: RebuildTarget, oldFull: string, repoUri: string, token: string, say: (note: string) => void): Promise<{ newDigest: string; after: ImageScan; db: string }> {
  if (!BASE_TAG.test(t.base) || !/^[A-Za-z0-9_.-]+$/.test(t.tag) || !/^[A-Za-z0-9_.-]+$/.test(t.newTag)) throw new Error("A name is not one that this rebuild accepts.");
  const work = mkdtempSync(join(tmpdir(), "df-rebuild-"));
  const cfg = mkdtempSync(join(tmpdir(), "df-docker-"));
  writeFileSync(join(cfg, "config.json"), "{}");
  const host = (await run(DOCKER, ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], process.env)).trim();
  const env: NodeJS.ProcessEnv = { ...process.env, DOCKER_CONFIG: cfg, ...(host ? { DOCKER_HOST: host } : {}) };
  const oldRef = `${repoUri}@${oldFull}`, newRef = `${repoUri}:${t.newTag}`;
  const boxes: string[] = [];
  let pushed = false;
  try {
    say("Logging in to the registry.");
    await run(DOCKER, ["login", "--username", "AWS", "--password-stdin", repoUri.split("/")[0]], env, token);
    say("Reading the app file out of the old image.");
    await run(DOCKER, ["pull", "--platform", "linux/amd64", "--quiet", oldRef], env);
    const oldBox = `df-old-${randomUUID().slice(0, 8)}`; boxes.push(oldBox);
    await run(DOCKER, ["create", "--platform", "linux/amd64", "--name", oldBox, oldRef], env);
    await run(DOCKER, ["cp", `${oldBox}:/app.txt`, join(work, "app.txt")], env);
    say(`Building ${t.newTag} on ${t.base}.`);
    const base = `public.ecr.aws/amazonlinux/amazonlinux:${t.base}`;
    const newBox = `df-new-${randomUUID().slice(0, 8)}`; boxes.push(newBox);
    await run(DOCKER, ["create", "--platform", "linux/amd64", "--name", newBox, base], env);
    await run(DOCKER, ["cp", join(work, "app.txt"), `${newBox}:/app.txt`], env);
    await run(DOCKER, ["commit", newBox, newRef], env);
    say(`Pushing ${t.newTag}.`);
    pushed = true;
    await run(DOCKER, ["push", "--quiet", newRef], env);
  } catch (e) {
    throw Object.assign(new Error(clean((e as Error).message)), { pushStarted: pushed });
  } finally {
    for (const b of boxes) await run(DOCKER, ["rm", "-f", b], env).catch(() => "");
    for (const r of [newRef, oldRef]) await run(DOCKER, ["image", "rm", "-f", r], env).catch(() => "");
    rmSync(work, { recursive: true, force: true });
    rmSync(cfg, { recursive: true, force: true });
  }
  // The read-back: ECR itself says the new tag exists with a new digest, and the old tag is untouched.
  const [newDigest, oldNow] = [await digestOf(t.newTag), await digestOf(t.tag)];
  if (!newDigest) throw Object.assign(new Error("ECR does not list the new tag after the push."), { pushStarted: true });
  if (oldNow !== oldFull) throw Object.assign(new Error("The old tag is not the image that was approved any more."), { pushStarted: true });
  if (newDigest === oldFull) throw Object.assign(new Error("The new tag points at the old image."), { pushStarted: true });
  say(`Scanning ${t.newTag}.`);
  let after: ImageScan;
  const db: { updated?: string; problem?: string } = {};
  try {
    after = readTrivy(await trivy(newRef, token, true), t.newTag, newDigest, new Date().toISOString(), true);
    Object.assign(db, trivyDb());
    if (db.problem) after = { ...readTrivy(null, t.newTag, newDigest, new Date().toISOString(), true), error: db.problem };
  } catch (e) { after = { ...readTrivy(null, t.newTag, newDigest, new Date().toISOString(), true), error: clean((e as Error).message) }; }
  return { newDigest, after, db: db.updated ?? "" };
}

/** Goal E: one Approve turns the proposals the page showed into proposed Dockerfile changes: ONE text file each, in the DF-owned proposals folder. Nothing else:
 *  no push, no pull request, no write to AWS or to any other repository. A person opens the pull request. It is quick, so it has no job. */
export async function startContainerPropose(body: { set?: unknown }, who: string, approval: Approval) {
  await checkAccount(true);
  if (containersBusy()) throw new ContainerRefusal(409, "A check or a rebuild is already running.");
  const c = lastCheck();
  if (!c || !c.repo) throw new ContainerRefusal(409, "There is no check of this lab's repo yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= FRESH_MS) throw new ContainerRefusal(409, "The last container check is more than an hour old. Check again, then approve.");
  const fixes = fixesOf(c);
  if (typeof body.set !== "string" || body.set !== proposalDigest(c, fixes)) throw new ContainerRefusal(409, "The list of proposals changed. Look again, then approve.");
  if (!fixes.length) throw new ContainerRefusal(400, "No image has a proposed fix.");
  // Every name is checked, and no two are the same, before the first file is written: an approval writes all of them or none.
  const made = madeOf(c, fixes);
  if (new Set(made.map((m) => m.path)).size !== made.length) throw new ContainerRefusal(409, "Two proposals would have the same file name. Nothing was written.");
  mkdirSync(PROPOSALS, { recursive: true, mode: 0o700 });
  // All-or-none: every file is written to a temporary name first, and only when all of them are written are they renamed into place. A failure removes what this call made.
  const files = made.map((m) => m.path), tmp = made.map((m) => `${m.path}.${randomUUID()}.tmp`), placed: string[] = [];
  let entry: ReturnType<typeof ledger.record>;
  try {
    made.forEach((m, i) => writeFileSync(tmp[i], m.text, { mode: 0o600, flag: "wx" }));
    made.forEach((m, i) => { renameSync(tmp[i], m.path); placed.push(m.path); });
    // The log line is part of the same all-or-none: if it cannot be written, the files are removed too (a change is never left without its log line).
    entry = ledger.record({ kind: "container-proposal", mode: "LAB", who, approval, what: `Write ${files.length === 1 ? "one proposed Dockerfile change" : `${files.length} proposed Dockerfile changes`} for ${fixes.map((f) => f.source.tag).join(", ")}`,
      outcome: `Written as ${files.length === 1 ? "a file" : "files"} in the DF-owned folder: ${files.join(", ")}. Nothing was pushed, no pull request was opened, and no other repository was written. A person opens the pull request.` });
  } catch (e) {
    for (const t of tmp) rmSync(t, { force: true });
    for (const f of placed) rmSync(f, { force: true });
    throw new ContainerRefusal(500, `The proposal files could not be written (${(e as Error).message}). Nothing was kept.`);
  }
  log(`container proposals written: ${files.length} (${approval})`);
  return { files, entryId: entry.id };
}

/** One Approve: rebuild the listed images of this lab's own repo on the newest Amazon Linux 2023 base as NEW tags, one at a time, then scan again and compare with the Amazon Linux advisories. */
export async function startContainerRebuild(body: { set?: unknown }, who: string, approval: Approval) {
  await checkAccount(true);
  if (containersBusy()) throw new ContainerRefusal(409, "A check or a rebuild is already running.");
  const c = lastCheck();
  if (!c || !c.repo) throw new ContainerRefusal(409, "There is no check of this lab's repo yet. Check first.");
  if (Date.now() - Date.parse(c.at) >= FRESH_MS) throw new ContainerRefusal(409, "The last container check is more than an hour old. Check again, then approve.");
  const targets = rebuildTargets(c.images, c.base);
  if (typeof body.set !== "string" || body.set !== setDigest(targets)) throw new ContainerRefusal(409, "The list of images changed. Look again, then approve.");
  if (!targets.length) throw new ContainerRefusal(400, "No image to rebuild.");
  const what = rebuildWhat(targets);
  // The decision is on disk before anything is sent to AWS.
  const entry = ledger.record({ kind: "container-fix", mode: "LAB", who, approval, what, outcome: "Started" });
  const id = randomUUID();
  const results: RebuildResult[] = targets.map((t) => ({ tag: t.tag, newTag: t.newTag, status: "waiting", note: "" }));
  const job: Job = { state: "running", kind: "rebuild", results, entryId: entry.id };
  jobs.set(id, job);
  const startedAt = new Date().toISOString();
  log(`container rebuild ${id} started: ${what} (${approval})`);
  void (async () => {
    const images: ImageProof[] = [];
    let stopped = false;
    try {
      const repos = await aws<{ arn: string; uri: string }[]>(["ecr", "describe-repositories", "--repository-names", REPO, "--query", "repositories[].{arn:repositoryArn,uri:repositoryUri}"]);
      const repo = repos?.[0];
      if (!repo || !(await repoIsOurs(repo.arn))) throw new Error("The repo is not this lab's own repo any more.");
      const token = Buffer.from(await aws<string>(["ecr", "get-authorization-token", "--query", "authorizationData[0].authorizationToken"]), "base64").toString("utf8").replace(/^AWS:/, "");
      const feed = loadAlas();
      const days = feed ? feedStaleDays(feed) : undefined;
      const feedText = !feed ? "No Amazon Linux advisory feed on this Mac: run lab/tools/alas-refresh.sh." : days !== undefined ? feedReason(feed)(days) : `Amazon Linux advisories, fetched ${feed.fetchedAt}`;
      const alasOf = feed && days === undefined ? alasFixedOf(feed.index) : undefined;
      const advisoryOf = feed ? alasAdvisoryOf(feed.advisory) : undefined;
      for (const [n, t] of targets.entries()) {
        const set = (status: RebuildResult["status"], note: string) => { results[n] = { ...results[n], status, note }; };
        if (stopped) { set("not-started", "Not started, because an earlier image gave no clear answer."); continue; }
        set("building", "");
        try {
          // Guard, read from AWS now: the old tag is still the approved image, and the new tag is free.
          // The page and the Approve hold the first 12 characters of the digest; the pull needs the whole one, read from ECR now.
          const oldFull = await digestOf(t.tag);
          if (!oldFull || !oldFull.replace(/^sha256:/, "").startsWith(t.digest)) throw Object.assign(new Error("The old tag is not the image that was approved. Nothing was changed."), { pushStarted: false });
          if (await digestOf(t.newTag)) throw Object.assign(new Error("The new tag exists already. Nothing was changed."), { pushStarted: false });
          const { newDigest, after, db } = await rebuildOne(t, oldFull, repo.uri, token, (note) => set("building", note));
          const before = c.images.find((i) => i.tag === t.tag)!;
          const rows = packageRows(before, after, alasOf, advisoryOf);
          images.push({ tag: t.tag, newTag: t.newTag, base: t.base, oldDigest: t.digest, newDigest: newDigest.replace(/^sha256:/, "").slice(0, 12), before: before.total, after: after.total, scanned: after.scanned, baseNow: after.os, baseOk: after.scanned && after.os === baseOs(t.base), rows, feed: `${feedText}. Trivy database updated ${db || "(date not read)"}` });
          set("rebuilt", `${t.newTag} is in ECR.`);
          log(`container rebuild ${id} ${t.tag}: rebuilt as ${t.newTag}`);
        } catch (e) {
          const started = (e as { pushStarted?: boolean }).pushStarted !== false;
          const note = clean((e as Error).message);
          log(`container rebuild ${id} ${t.tag}: ${note}`);
          if (started) { stopped = true; set("unknown", `${note} We do not know if the new image was made. It was not tried again.`); }
          else set("failed", note);
        }
      }
    } catch (e) {
      const note = clean((e as Error).message);
      results.forEach((r, i) => { if (r.status === "waiting") results[i] = { ...r, status: "failed", note: `Nothing was changed. ${note}` }; });
    }
    const base = { results: results.map((r) => ({ ...r })), images };
    const proof: ContainerProof = { ...base, startedAt, finishedAt: new Date().toISOString(), approver: who, approval,
      doer: "Plain docker commands of the bridge on this Mac, on this lab's own ECR repo only: pull the old image by digest, copy its app file, create a container from the newest Amazon Linux 2023 base, commit it as a new tag, push",
      reviewer: `Trivy ${TRIVY_IMAGE.split("@")[0].split("/").pop()} (pinned by digest) scanned the new image, read-only, and the Amazon Linux advisories were the second source` };
    job.proof = proof;
    job.ok = containerProofOk(proof);
    job.outcome = containerOutcome(proof);
    ledger.patch(entry.id, { outcome: job.outcome, containers: proof });
    log(`container rebuild ${id} finished: ${job.outcome}`);
    try { await check(); } catch (e) { log(`container check after the rebuild failed: ${clean((e as Error).message)}`); }
    job.state = "done";
  })();
  return { jobId: id };
}
