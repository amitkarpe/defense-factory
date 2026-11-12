// Container images (Goal 12): the Operations tab's Container images card.
// One click lists the images of THIS LAB's own ECR repo (defense-factory-<lab>-images) and scans each with Trivy, run as a throwaway docker container (`docker run --rm`, official image pinned by digest, read-only).
// Another repo of the account is counted and named "not scanned here". Nothing is written to AWS by a check.
// The tags of the repo itself are read first: a repo with this lab's name but without this project's tags is treated like any other repo.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { containerSummary, readTrivy, type ImageScan, type TrivyReport } from "../app/src/core/containers.ts";
import { nextDue } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { aws, checkAccount, clean } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { LAB } from "./lab.ts";

const DIR = process.env.DF_CONTAINERS_DIR ?? join(dirname(ledger.LEDGER_FILE), "containers");
const LAST = join(DIR, "last-check.json");
/** Trivy keeps its vulnerability database here, outside Git. It is mounted into the throwaway container. */
const CACHE = process.env.DF_TRIVY_CACHE ?? join(homedir(), ".AGENTS-temp", "defense-factory", "trivy-cache");
/** The official Trivy image, pinned by digest (Trivy 0.76.2, read 12 Nov 2026). No scanner is installed on the machine; plain docker runs it, on any docker runtime. */
export const TRIVY_IMAGE = process.env.DF_TRIVY_IMAGE ?? "ghcr.io/aquasecurity/trivy@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb";
const DOCKER = process.env.DF_DOCKER ?? "docker";
const DAYS = 7;
/** This lab's own repo. A name that another lab or another project could not have. */
export const REPO = `defense-factory-${LAB.name}-images`;

export class ContainerRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

interface Check { at: string; repo: boolean; images: ImageScan[]; otherRepos: number }
interface Job { state: "running" | "done"; error?: string }
const jobs = new Map<string, Job>();
let last: Check | null | undefined;

const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
export const containersBusy = () => [...jobs.values()].some((j) => j.state === "running");

function lastCheck(): Check | null {
  if (last === undefined) { try { last = JSON.parse(readFileSync(LAST, "utf8")) as Check; } catch { last = null; } }
  return last;
}

/** True when the repo carries this project's tag and this lab's Lab tag. Read on the repo itself, not on a list. */
async function repoIsOurs(arn: string): Promise<boolean> {
  const n = await aws<number>(["ecr", "list-tags-for-resource", "--resource-arn", arn,
    "--query", `length(tags[?(Key=='project' && Value=='defense-factory') || (Key=='Lab' && Value=='${LAB.name}')])`]);
  return n === 2;
}

/** Trivy on one image, as JSON, in a throwaway container (`--rm`, named, so a stuck one can be removed). The ECR login is a short-lived token read now:
 *  it goes to the container by name (`-e NAME`), so it is never in a command line; it lives only in this child process's environment. */
export function trivyArgs(image: string, name: string): string[] {
  return ["run", "--rm", "--name", name, "-e", "TRIVY_USERNAME", "-e", "TRIVY_PASSWORD", "-v", `${CACHE}:/cache`, TRIVY_IMAGE,
    "image", "--platform", "linux/amd64", "--scanners", "vuln", "--format", "json", "--quiet", "--cache-dir", "/cache", image];
}
function trivy(image: string, token: string): Promise<TrivyReport> {
  mkdirSync(CACHE, { recursive: true });
  const name = `df-trivy-${randomUUID().slice(0, 8)}`;
  return new Promise((resolve, reject) => {
    execFile(DOCKER, trivyArgs(image, name), { timeout: 5 * 60_000, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, TRIVY_USERNAME: "AWS", TRIVY_PASSWORD: token } }, (err, stdout, stderr) => {
      if (err) {
        // A scan that timed out or was cut must not leave its container: remove it by name (harmless when it is already gone).
        execFile(DOCKER, ["rm", "-f", name], () => undefined);
        return reject(new Error(clean(String(stderr).split("\n").filter(Boolean).slice(-2).join(" ") || err.message)));
      }
      try { resolve(JSON.parse(stdout) as TrivyReport); } catch { reject(new Error("The scan did not give an answer that could be read.")); }
    });
  });
}

/** Reads the lab's repo and scans its images. Read-only. */
async function check(): Promise<Check> {
  await checkAccount(true);
  const repos = await aws<{ n: string; arn: string; uri: string }[]>(["ecr", "describe-repositories", "--query", "repositories[].{n:repositoryName,arn:repositoryArn,uri:repositoryUri}"]);
  const mine = (repos ?? []).find((r) => r.n === REPO);
  const own = !!mine && await repoIsOurs(mine.arn);
  const otherRepos = (repos ?? []).filter((r) => r.n !== REPO || !own).length;
  const images: ImageScan[] = [];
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
      }
    }
  }
  const made: Check = { at: new Date().toISOString(), repo: !!mine && own, images, otherRepos };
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
  return { ...base, checked: true as const, at: c.at, hasRepo: c.repo, summary: containerSummary(c.images, c.otherRepos), images: c.images, otherRepos: c.otherRepos };
}

export function containerJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new ContainerRefusal(404, "Not found.");
  return { state: j.state, error: j.error };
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
      ledger.record({ kind: "container-check", mode: "LAB", who, approval, what: "Container image check of this lab's repo (read-only)", outcome: containerSummary(made.images, made.otherRepos) });
      log(`container check: ${containerSummary(made.images, made.otherRepos)}`);
    } catch (e) { job.error = clean((e as Error).message); log(`container check failed: ${job.error}`); }
    job.state = "done";
  })();
  return { jobId: id };
}
