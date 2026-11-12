// The monthly image (Goal 7): the Operations tab's image card.
// One click copies the patched builder (lab server a) to an image. After Approve the lab servers are replaced
// from it: one server at a time, a health check after each, stop at the first problem. A roll-back puts the
// servers back on the image they had. Old images of this project are deleted on request.

import { randomUUID } from "node:crypto";
import { BASE, OTHER, builderOf, cannotMake, deletable, healthProblem, imageName, imageOutcome, imageSummary, missingMembers, newestImage, replaceTargets, rollbackTargets,
  type ImageProof, type LabImage, type ReplaceResult, type ServerImage } from "../app/src/core/images.ts";
import { nextDue, readPatchState, type PatchState } from "../app/src/core/patching.ts";
import type { Approval } from "../app/src/core/ledger.ts";
import { CHECK_DOCUMENT, baseImageName, checkAccount, clean, createImage, deleteImage, instances, isOnline, ownImageSnapshots, ownImages, parseCheck, patchStates,
  runDocument, runPatchBaseline, setServerImage, stackServer, stackState, waitStack, type Instance, type OwnImage } from "./aws.ts";
import * as ledger from "./ledger.ts";
import { plural } from "../app/src/core/plural.ts";
import { serverLetter, type ServerLetter } from "../app/src/core/labname.ts";
import { LAB } from "./lab.ts";
import type { AutoRun } from "../app/src/core/earned.ts";
import { hooks } from "./autohooks.ts";

const IMAGE_WAIT_MS = Number(process.env.DF_IMAGE_WAIT_MS ?? 25 * 60_000);
const STACK_WAIT_MS = Number(process.env.DF_REPLACE_WAIT_MS ?? 15 * 60_000);
const ONLINE_WAIT_MS = Number(process.env.DF_ONLINE_WAIT_MS ?? 8 * 60_000);
const SCAN_WAIT_MS = Number(process.env.DF_PATCH_SCAN_WAIT_MS ?? 10 * 60_000);
/** A new image is due this many days after the newest one. */
const DAYS = 30;

export class ImageRefusal extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

type Kind = "make" | "replace" | "roll-back" | "delete";
interface Job { kind: Kind; state: "running" | "done"; note: string; results: ReplaceResult[]; proof?: ImageProof; outcome?: string; ok?: boolean; entryId: string }
const jobs = new Map<string, Job>();

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const log = (text: string) => console.log(`${new Date().toISOString()} ${clean(text)}`);
/** The letter of a server of this lab's stack that an image can be set on (a to h); null for any other server. */
const letterOf = (server: string): ServerLetter | null => serverLetter(LAB, server);

/** True while an image is made, servers are replaced or rolled back, or images are deleted. Fixes and patching wait for it, and the other way round. */
export const imagesBusy = () => [...jobs.values()].some((j) => j.state === "running");

interface Now { fleet: number; list: Instance[]; own: OwnImage[]; base: string; servers: ServerImage[]; images: LabImage[]; states: Map<string, PatchState> }
async function read(): Promise<Now> {
  const [list, own, stack] = await Promise.all([instances(), ownImages(), stackState()]);
  const raw = await patchStates(list);
  const states = new Map(list.map((i) => [i.name, readPatchState(i.name, raw.get(i.name))]));
  const nameOf = new Map(own.map((i) => [i.id, i.name]));
  const servers = list.map((i) => ({ server: i.name, image: nameOf.get(i.image) ?? (stack && i.image === stack.base ? BASE : OTHER), launched: i.launched, patch: states.get(i.name) }));
  const images = own.filter((i) => ["pending", "available", "failed"].includes(i.state))
    .map((i) => ({ name: i.name, createdAt: i.createdAt, state: i.state as LabImage["state"], builder: i.builder, installed: i.installed, usedBy: servers.filter((s) => s.image === i.name).map((s) => s.server) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { fleet: stack?.servers ?? 2, list, own, base: stack?.base ?? "", servers, images, states };
}

/** The last replace or roll-back in the log, with its proof. */
const lastChange = () => ledger.readAll().find((e) => (e.kind === "image-replace" || e.kind === "image-rollback") && e.image);

/** Everything the monthly image card shows. Read-only. */
export async function imagesNow() {
  await checkAccount();
  const now = await read();
  const newest = newestImage(now.images);
  const builder = builderOf(now.servers.map((s) => s.server));
  const last = lastChange();
  const running = [...jobs.entries()].find(([, j]) => j.state === "running");
  return {
    servers: now.servers, images: now.images, newest: newest?.name, summary: imageSummary(now.servers, now.images), baseName: await baseImageName(now.base),
    due: nextDue(newest?.createdAt, new Date(), DAYS),
    /** Why a new image cannot be made now. Empty: it can. */
    cannotMake: now.images.some((i) => i.state === "pending") ? "An image is being made." : cannotMake(builder ? now.states.get(builder) : undefined),
    /** The servers that Approve would replace, in order. */
    replace: newest ? replaceTargets(now.servers, newest.name).map((s) => s.server) : [],
    old: deletable(now.images),
    /** The servers that a roll-back of the last replace would put back, with the image each one had. */
    rollback: rollbackTargets(last?.image).filter((t) => now.servers.some((s) => s.server === t.server && s.image !== t.to))
      .filter((t) => t.to === BASE || now.images.some((i) => i.name === t.to && i.state === "available")),
    lastProof: last?.image,
    ...(running ? { job: { id: running[0], kind: running[1].kind } } : {}),
  };
}

export function imageJob(id: string) {
  const j = jobs.get(id);
  if (!j) throw new ImageRefusal(404, "Not found.");
  return { kind: j.kind, state: j.state, note: j.note, results: j.results, proof: j.proof, outcome: j.outcome, ok: j.ok, entryId: j.entryId };
}

async function ready(otherWork: () => string | null): Promise<Now> {
  await checkAccount(true);
  const busy = otherWork();
  if (busy) throw new ImageRefusal(409, busy);
  if (imagesBusy()) throw new ImageRefusal(409, "Image work is already running.");
  return read();
}

function begin(kind: Kind, note: string, entryId: string, results: ReplaceResult[] = []): { id: string; job: Job } {
  const id = randomUUID();
  const job: Job = { kind, state: "running", note, results, entryId };
  jobs.set(id, job);
  return { id, job };
}

/** One click: copy the patched builder to an image. The builder restarts once. Nothing else changes. */
export async function startMake(who: string, approval: Approval, otherWork: () => string | null, auto?: AutoRun, still?: () => string | null) {
  const now = await ready(otherWork);
  const builder = now.list.find((i) => i.name === builderOf(now.list.map((x) => x.name)));
  const state = builder ? now.states.get(builder.name) : undefined;
  const why = now.images.some((i) => i.state === "pending") ? "An image is being made." : cannotMake(state);
  if (!builder || !state || why) throw new ImageRefusal(409, why || "Lab server a is not running.");
  const name = imageName();
  // Patches that wait for a restart count as installed: the image copy restarts the builder.
  const patched = state.installed + state.restartPending;
  // A start by itself asks once more, with no wait before the line is written (Stop, or another automatic run, may have come during the waits above).
  const stop = still?.();
  if (stop) throw new ImageRefusal(409, stop);
  // The decision is on disk before anything is sent to AWS.
  const entry = ledger.record({ kind: "image-made", mode: "LAB", who, approval,
    what: `Monthly image ${name}, a copy of ${builder.name}: ${plural(patched, "approved patch")} installed, none missing. The server restarts once.`, outcome: "Started", ...(auto ? { auto } : {}) });
  const { id, job } = begin("make", `Copying ${builder.name} to an image. The server restarts once.`, entry.id);
  log(`image ${id} started: ${name} from ${builder.name} (${approval})`);
  void (async () => {
    const started = Date.now();
    let outcome = "";
    let online = false;
    try {
      // The builder counts as used from now, so it does not delete itself as idle during the copy. This reads; it changes no package.
      await runDocument(CHECK_DOCUMENT, builder.id, ["kernel"], false, 60_000, `defense-factory image ${id.slice(0, 8)}: builder in use`);
      const made = await createImage(builder.id, name, builder.name, patched);
      if (made.status === "NotSent") outcome = `No image was made. ${made.error ?? ""}`.trim();
      else if (made.status !== "Success") outcome = "We do not know if the image was started. It was not tried again. Look in the lab before making another one.";
      else {
        let image: OwnImage | undefined;
        while (Date.now() - started < IMAGE_WAIT_MS) {
          await sleep(10_000);
          image = (await ownImages().catch(() => [])).find((i) => i.name === name) ?? image;
          if (image && image.state !== "pending") break;
        }
        if (image?.state !== "available") outcome = image?.state === "failed" ? `The image ${name} failed. Delete it with "Delete old images".` : `The image ${name} was not ready in time. Look again later.`;
        else {
          job.note = `The image is ready. Waiting until ${builder.name} is online again.`;
          for (const end = Date.now() + ONLINE_WAIT_MS; Date.now() < end && !online; await sleep(5000)) online = await isOnline(builder.id);
          job.ok = true;
          outcome = `Image ${name} is ready, in ${Math.max(1, Math.round((Date.now() - started) / 60_000))} minutes. ${builder.name} ${online ? "is online again" : "was not online again in time: look"}.`;
        }
      }
    } catch (e) { outcome = `The image work stopped: ${clean((e as Error).message)}`; }
    job.outcome = outcome;
    // Goal 32: the result in a form the record of the type "monthly-image" reads.
    ledger.patch(entry.id, { outcome, made: { image: name, ok: job.ok === true, online, finishedAt: new Date().toISOString() } });
    log(`image ${id} finished: ${outcome}`);
    job.state = "done";
    hooks.proved?.("monthly-image");
  })();
  return { jobId: id };
}

/** The check of one new server: online, in use from now, and what its own patch scan says. */
async function health(kind: ImageProof["kind"], letter: ServerLetter, server: string, tag: string): Promise<{ problem: string; note: string }> {
  const id = await stackServer(letter);
  if (!(await instances()).some((i) => i.id === id && i.name === server)) return { problem: "The new server is not running.", note: "" };
  let online = false;
  for (const end = Date.now() + ONLINE_WAIT_MS; Date.now() < end && !online; await sleep(5000)) online = await isOnline(id);
  if (!online) return { problem: "The new server did not come online in time.", note: "" };
  const check = await runDocument(CHECK_DOCUMENT, id, ["kernel"], false, 90_000, `defense-factory ${tag}: check`);
  if (check.status !== "Success") return { problem: "The new server did not answer the check command.", note: "" };
  const kernel = parseCheck(check.output).kernel;
  const since = Date.now();
  const scan = await runPatchBaseline(id, "Scan", randomUUID(), false, SCAN_WAIT_MS, `defense-factory ${tag}: scan`);
  if (scan.status !== "Success") return { problem: "The patch scan of the new server did not complete.", note: "" };
  let state: PatchState | undefined;
  for (let tries = 0; tries < 24; tries++) {
    state = readPatchState(server, (await patchStates([{ id, name: server, launched: "", image: "" }]).catch(() => new Map())).get(server));
    if (state.operation === "Scan" && state.at && Date.parse(state.at) >= since - 60_000) break;
    state = undefined;
    await sleep(5000);
  }
  const problem = healthProblem(kind, state);
  return { problem, note: problem ? "" : `Online. Patch scan: ${state!.missing} missing, ${state!.restartPending} waiting for a restart. Running kernel ${kernel || "unknown"}.` };
}

interface Target { server: string; letter: ServerLetter; from: string; to: string; imageId: string }

/** Replaces the servers in this order: one at a time, a health check after each, stop at the first problem. */
function run(kind: ImageProof["kind"], image: string, targets: Target[], before: ServerImage[], who: string, approval: Approval, what: string) {
  const entry = ledger.record({ kind: kind === "replace" ? "image-replace" : "image-rollback", mode: "LAB", who, approval, what, outcome: "Started" });
  const { id, job } = begin(kind, "", entry.id, targets.map((t) => ({ server: t.server, from: t.from, to: t.to, status: "waiting", note: "" })));
  const startedAt = new Date().toISOString();
  log(`image ${kind} ${id} started: ${what} (${approval})`);
  void (async () => {
    let stopped = false;
    for (const [n, t] of targets.entries()) {
      const set = (status: ReplaceResult["status"], note: string) => { job.results[n] = { ...job.results[n], status, note }; };
      if (stopped) { set("not-started", "Not started, because the server before it did not complete."); continue; }
      try {
        set("replacing", "");
        const change = await setServerImage(t.letter, t.imageId);
        log(`image ${kind} ${id} ${t.server} -> ${t.to}: ${change.status}${change.error ? ` (${change.error})` : ""}`);
        if (change.status === "NotSent") { stopped = true; set("failed", `Nothing was changed. ${change.error ?? ""}`.trim()); continue; }
        if (change.status === "Unknown") { stopped = true; set("unknown", "We do not know if the change started. It was not tried again."); continue; }
        if (change.status === "Started") {
          const end = await waitStack(STACK_WAIT_MS);
          log(`image ${kind} ${id} ${t.server}: stack ${end}`);
          if (end === "RolledBack") { stopped = true; set("failed", "AWS could not start the new server. The old server stays, on the image it had."); continue; }
          if (end !== "Done") { stopped = true; set("unknown", "The lab stack did not come to rest in time. A person checks it."); continue; }
        }
        set("checking", "");
        const check = await health(kind, t.letter, t.server, `image ${kind} ${id.slice(0, 8)}`);
        log(`image ${kind} ${id} ${t.server}: ${check.problem || check.note}`);
        if (check.problem) { stopped = true; set("failed", `The server runs from ${t.to}, but the check did not pass: ${check.problem}`); continue; }
        set("replaced", check.note);
      } catch (e) { stopped = true; set("unknown", clean((e as Error).message)); }
    }
    // The read-back: which image each server runs from now, and its patch state, as AWS has it.
    const after = await read().then((now) => now.servers, () => before);
    const proof: ImageProof = { kind, image, results: job.results.map((r) => ({ ...r })), before, after, startedAt, finishedAt: new Date().toISOString(), approver: who, approval,
      doer: "AWS CloudFormation, the lab stack of this project: one setting changed per server (its image)",
      reviewer: "Each new server: online in Systems Manager, then its own patch scan in AWS Patch Manager" };
    job.proof = proof;
    job.outcome = imageOutcome(proof);
    job.ok = proof.results.every((r) => r.status === "replaced");
    ledger.patch(entry.id, { outcome: job.outcome, image: proof });
    log(`image ${kind} ${id} finished: ${job.outcome}`);
    job.state = "done";
  })();
  return { jobId: id };
}

function allRunning(now: Now) {
  const refusal = missingMembers(now.fleet, now.servers.map((s) => letterOf(s.server)));
  if (refusal) throw new ImageRefusal(409, refusal);
}

function targetsFor(now: Now, wanted: { server: string; to: string }[]): Target[] {
  return wanted.map(({ server, to }) => {
    const letter = letterOf(server);
    const from = now.servers.find((s) => s.server === server)?.image;
    const imageId = to === BASE ? "" : now.own.find((i) => i.name === to && i.state === "available")?.id;
    if (!letter || !from) throw new ImageRefusal(409, `${server} is not a running lab server.`);
    if (imageId === undefined) throw new ImageRefusal(409, `The image ${to} is not there any more.`);
    return { server, letter, from, to, imageId };
  });
}

/** Approve: replace the servers with the named image. It must be the newest ready image, so the page and the lab mean the same one. */
export async function startReplace(body: { image?: unknown }, who: string, approval: Approval, otherWork: () => string | null) {
  const now = await ready(otherWork);
  allRunning(now);
  const newest = newestImage(now.images);
  if (!newest) throw new ImageRefusal(409, "No image is ready. Make one first.");
  if (body.image !== newest.name) throw new ImageRefusal(409, "The newest image changed. Look again, then approve.");
  const targets = targetsFor(now, replaceTargets(now.servers, newest.name).map((s) => ({ server: s.server, to: newest.name })));
  if (!targets.length) throw new ImageRefusal(400, "Every server already runs from this image.");
  return run("replace", newest.name, targets, now.servers, who, approval,
    `Replace ${plural(targets.length, "server")} with image ${newest.name}, one at a time: ${targets.map((t) => t.server).join(", then ")}`);
}

/** Roll-back of the last replace: every server it changed goes back to the image it had before. One at a time, same checks. */
export async function startRollback(who: string, approval: Approval, otherWork: () => string | null) {
  const now = await ready(otherWork);
  allRunning(now);
  const wanted = rollbackTargets(lastChange()?.image).filter((t) => now.servers.some((s) => s.server === t.server && s.image !== t.to));
  if (!wanted.length) throw new ImageRefusal(409, "There is no replace to roll back.");
  const targets = targetsFor(now, wanted);
  return run("roll-back", [...new Set(targets.map((t) => t.to))].join(", "), targets, now.servers, who, approval,
    `Roll back ${plural(targets.length, "server")} to the image before, one at a time: ${targets.map((t) => `${t.server} to ${t.to}`).join(", then ")}`);
}

/** Deletes this project's old images and their snapshots: the ones no server runs from. The newest ready image stays. */
export async function startDelete(who: string, approval: Approval, otherWork: () => string | null) {
  const now = await ready(otherWork);
  const names = deletable(now.images);
  if (!names.length) throw new ImageRefusal(400, "There is no old image to delete.");
  const entry = ledger.record({ kind: "image-deleted", mode: "LAB", who, approval, what: `Delete ${plural(names.length, "old image")} that no server runs from: ${names.join(", ")}`, outcome: "Started" });
  const { id, job } = begin("delete", `Deleting ${plural(names.length, "old image")}.`, entry.id);
  log(`image delete ${id} started: ${names.join(", ")} (${approval})`);
  void (async () => {
    let images = 0, snapshots = 0, problem = "";
    for (const name of names) {
      const r = await deleteImage(name);
      log(`image delete ${id} ${name}: ${r.deleted ? `gone, ${plural(r.snapshots, "snapshot")}` : "not deleted"}${r.error ? ` (${r.error})` : ""}`);
      if (r.deleted) { images += 1; snapshots += r.snapshots; }
      if (r.error) { problem = `${name}: ${clean(r.error)}`; break; } // stop at the first problem
    }
    // The read-back: what AWS still holds for this project.
    const left = await Promise.all([ownImages(), ownImageSnapshots()]).then(([own, snaps]) => `Read back from AWS: ${plural(own.length, "image")} and ${plural(snaps, "snapshot")} of this project left.`, () => "The read-back did not work.");
    job.ok = !problem;
    job.outcome = `${problem ? "Stopped. " : ""}Deleted ${plural(images, "image")} and ${plural(snapshots, "snapshot")}. ${left}${problem ? ` Problem: ${problem}` : ""}`;
    ledger.patch(entry.id, { outcome: job.outcome });
    log(`image delete ${id} finished: ${job.outcome}`);
    job.state = "done";
  })();
  return { jobId: id };
}
